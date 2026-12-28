package com.jeju.inventory.document;

import com.jeju.inventory.common.Texts;
import com.jeju.inventory.master.Vehicle;
import com.jeju.inventory.master.VehicleRepository;
import com.jeju.inventory.master.Vendor;
import com.jeju.inventory.master.VendorAlias;
import com.jeju.inventory.master.VendorAliasRepository;
import com.jeju.inventory.master.VendorRepository;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * 판독한 거래처·차량번호 글자를 기준 정보에 연결한다. 공백·대소문자를 무시하고 같은지만 본다.
 * 차량번호만은 같지 않을 때 끝 4자리로 한 번 더 찾는다(matchVehicle). 끝 2자리로는 찾지 않는다(아래 matchVehicle 설명).
 * 못 찾으면 null이며, 원문은 문서에 그대로 남아 관리팀이 보고 고를 수 있다.
 */
@Component
@RequiredArgsConstructor
public class HeaderMatcher {

    /**
     * 숫자 사이에 낀 l·I·|는 1, O는 0을 OCR이 잘못 읽은 것으로 본다("3l09호" → 3109). 입고 품번을 찾을 때와 같은 규칙이다
     * (MasterSnapshot.loosePartNo). 찾을 때만 바꾸고 원문은 그대로 둔다.
     */
    private static final Pattern ONE_BETWEEN_DIGITS = Pattern.compile("(?<=\\d)[lI|](?=\\d)");
    private static final Pattern ZERO_BETWEEN_DIGITS = Pattern.compile("(?<=\\d)[Oo](?=\\d)");
    private static final Pattern DIGITS = Pattern.compile("\\d{4,}");
    /** 한 줄에 차량번호를 나란히 적을 때 나누는 표시 */
    private static final Pattern SEPARATOR = Pattern.compile("[\\s,，/·&]+|및");
    /**
     * 차량번호 모양: (제주)79아3114, 3114, 3114호, 3114번차. "아"를 0·01·+로 읽은 7903114, 79013114, 79+3114도 포함.
     * 품번 앞부분(43141)이나 주행거리(313114)는 끝 4자리가 차량과 같아도 이 모양이 아니다.
     */
    private static final Pattern PLATE_SHAPE =
            Pattern.compile("(?:[가-힣]{0,2}\\S{2}[가-힣+\\d]{1,2})?\\d{4}(?:[호번차][가-힣]{0,2})?");
    /** 차량번호를 앞부분(79아)과 끝 4자리로 나눈다. 앞의 "제주"와 뒤의 "호·번차"는 뺀다 */
    private static final Pattern FRONT_AND_LAST =
            Pattern.compile("(?:제주)?(.*?)(\\d{4})(?:[호번차][가-힣]{0,2})?");
    /**
     * 비스듬히 쓴 1을 /로 읽은 번호(3/81 → 3181, 3//6 → 3116). 숫자와 /를 합쳐 꼭 네 자리일 때만 본다. 숫자가 틀리거나
     * 빠진 번호(7143, 147, 3/447)는 무엇이 맞는지 알 수 없어 고치지 않는다(2026-12-28 staging 정비일지 3장).
     */
    private static final Pattern SLASH_FOR_ONE =
            Pattern.compile("(?:제주)?(?:\\d{2}[가-힣])?(\\d(?=\\d*/)[\\d/]{3})(?:[호번차][가-힣]{0,2})?");
    /** OCR이 "아"를 잘못 읽은 모양: 7903114, 79013114, 79+3114, 790+3114 */
    private static final Pattern MISREAD_A = Pattern.compile("(?:0?\\+|01?)$");

    private final VendorRepository vendorRepository;
    private final VendorAliasRepository vendorAliasRepository;
    private final VehicleRepository vehicleRepository;

    /** 거래처명 또는 거래처별칭((주)한라부품상사 → 한라부품상사)과 같으면 그 거래처. */
    public Vendor matchVendor(String raw) {
        String key = Texts.normalize(raw);
        if (key.isEmpty()) {
            return null;
        }
        for (Vendor v : vendorRepository.findAll()) {
            if (v.isActive() && Texts.normalize(v.getName()).equals(key)) {
                return v;
            }
        }
        for (VendorAlias a : vendorAliasRepository.findAll()) {
            if (Texts.normalize(a.getAlias()).equals(key) && a.getVendor().isActive()) {
                return a.getVendor();
            }
        }
        return null;
    }

    /**
     * 차량번호(공백 없이 저장)와 같으면 그 차량. 사용 중지 차량은 연결하지 않는다.
     * 같은 차량이 없으면 끝 4자리로 찾는다: 정비원은 "3114호"처럼 끝 4자리만 적는 일이 많고 OCR도 "아"를 0으로 읽곤 해서,
     * 정비일지 58장 중 번호 전체가 같은 것은 10장뿐이었다(2026-12-16). 그 4자리로 끝나는 차량이 딱 1대일 때만 연결한다.
     * 4자리로도 못 찾으면 1을 /로 읽은 번호인지 본다(SLASH_FOR_ONE).
     * 끝 2자리만 적힌 번호("34번차", "72")로는 연결하지 않는다(2026-12-21 결정): 시험해 보니 "34번차"가 79아3134에 붙는 등
     * 잘못 연결될 위험이 커서, 차량 미확인으로 두고 관리팀이 사진을 보고 고르게 한다.
     */
    public Vehicle matchVehicle(String raw) {
        String key = Texts.normalize(raw);
        if (key.isEmpty()) {
            return null;
        }
        return find(activeVehicles(), raw);
    }

    /**
     * OCR이 읽은 줄들에 적힌 서로 다른 차량. 2대 이상이면 한 문서에 차량을 하나만 둘 수 있어 나눠 찍게 한다.
     * 잘못 세면 멀쩡한 서류가 다시 찍기에 갇히므로, 차량번호 모양이고 등록된 차량과 맞는 글자만 센다.
     */
    public List<Vehicle> vehiclesIn(List<String> ocrTexts) {
        List<Vehicle> active = activeVehicles();
        Set<Vehicle> found = new LinkedHashSet<>();
        for (String text : ocrTexts) {
            for (String word : SEPARATOR.split(text == null ? "" : text)) {
                String plate = readDigits(word);
                if (!PLATE_SHAPE.matcher(plate).matches()) {
                    continue;
                }
                Vehicle vehicle = find(active, plate);
                // 숫자만 7~8자리면 날짜(20261130)일 수 있어, 앞 두 자리까지 그 차량과 같아야 센다
                if (vehicle != null && (!plate.matches("\\d{7,}")
                        || vehicle.normalizedPlate().startsWith(plate.substring(0, 2)))) {
                    found.add(vehicle);
                }
            }
        }
        return List.copyOf(found);
    }

    private List<Vehicle> activeVehicles() {
        return vehicleRepository.findAll().stream().filter(Vehicle::isActive).toList();
    }

    private static Vehicle find(List<Vehicle> active, String raw) {
        String key = Texts.normalize(raw);
        for (Vehicle v : active) {
            if (v.normalizedPlate().equals(key)) {
                return v;
            }
        }
        String last = lastDigits(raw);
        if (last == null) {
            Matcher slash = SLASH_FOR_ONE.matcher(key);
            if (!slash.matches()) {
                return null;
            }
            last = slash.group(1).replace('/', '1');
        }
        String end = last;
        List<Vehicle> sameEnd = active.stream().filter(v -> end.equals(lastDigits(v.getPlateNo()))).toList();
        return sameEnd.size() == 1 ? sameEnd.get(0) : null;
    }

    /**
     * 차량번호 글자에서 이어진 숫자의 끝 4자리. 이어진 숫자가 4자리보다 짧으면("34번차") 알 수 없고,
     * 8자리보다 길면 차량번호가 아니다. 서로 다른 번호가 둘 이상이면("3164, 3124") 어느 차량인지 모르므로 null.
     */
    static String lastDigits(String text) {
        Set<String> ends = new LinkedHashSet<>();
        Matcher m = DIGITS.matcher(readDigits(text == null ? "" : text));
        while (m.find()) {
            if (m.group().length() > 8) {
                return null;
            }
            ends.add(m.group().substring(m.group().length() - 4));
        }
        return ends.size() == 1 ? ends.iterator().next() : null;
    }

    /**
     * 끝 4자리는 같은데 앞부분이 그 차량과 다르게 읽힌 것인지(관리팀 확인 항목). 예: 80바3114 → 79아3114.
     * 끝 4자리만 적은 서류나, OCR이 "아"를 0으로 읽는 것처럼 규칙으로 풀리는 오독은 제대로 읽은 것으로 보고 경고하지 않는다.
     * 경고가 많으면 정작 봐야 할 문서를 놓치기 때문이다(2026-12-16 결정).
     */
    static boolean matchedOnlyByLastDigits(String rawPlate, Vehicle vehicle) {
        String last = lastDigits(rawPlate);
        if (vehicle == null || last == null || !last.equals(lastDigits(vehicle.getPlateNo()))) {
            return false; // 연결 안 됨, 또는 관리팀이 사진을 보고 다른 차량을 직접 고름
        }
        Matcher read = FRONT_AND_LAST.matcher(Texts.normalize(readDigits(rawPlate)));
        if (!read.matches()) {
            return true;
        }
        String plate = vehicle.normalizedPlate();
        String front = plate.substring(0, plate.length() - 4);
        return !read.group(1).isEmpty() && !sameFront(MISREAD_A.matcher(read.group(1)).replaceFirst("아"), front);
    }

    /** 앞부분이 같거나 한 글자만 깨짐(T9아, 구9아 → 79아). 끝 4자리가 이미 같으므로 한 글자는 OCR 오독으로 본다. */
    private static boolean sameFront(String read, String front) {
        if (read.length() != front.length()) {
            return false;
        }
        int different = 0;
        for (int i = 0; i < front.length(); i++) {
            different += read.charAt(i) == front.charAt(i) ? 0 : 1;
        }
        return different <= 1;
    }

    private static String readDigits(String text) {
        return ZERO_BETWEEN_DIGITS.matcher(ONE_BETWEEN_DIGITS.matcher(text).replaceAll("1")).replaceAll("0");
    }
}
