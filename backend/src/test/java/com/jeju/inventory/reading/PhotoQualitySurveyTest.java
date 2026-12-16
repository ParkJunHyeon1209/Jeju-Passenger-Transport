package com.jeju.inventory.reading;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;

/**
 * 흐림 기준 숫자를 정하기 위한 측정 도구(시험 사진 120장 + 정답지). 평소 시험에서는 돌지 않고, 사진 폴더를 줄 때만 돈다.
 * 사진마다 선명도를 재서 정답지 "서류 목록" 시트의 조건(정상·흐림 등)과 나란히 적는다. 기준 숫자는 이 결과를 보고 사람이 정한다.
 *
 * <p>운영과 같게 재려고, 정비원 화면처럼 긴 변 1600px로 줄이고 JPEG 85%로 다시 저장한 사진을 잰다.
 */
@EnabledIfSystemProperty(named = "photos.dir", matches = ".+")
class PhotoQualitySurveyTest {

    /** 흐림 기준(관리자 설정 photo.blur_min과 같은 뜻). 다른 값으로 보려면 -Dblur.min=60 */
    private static final int BLUR_MIN = Integer.getInteger("blur.min", 5);

    @Test
    void 시험_사진의_선명도를_조건별로_잰다() throws Exception {
        Path dir = Path.of(System.getProperty("photos.dir"));
        Path answerKey;
        try (Stream<Path> files = Files.list(dir)) {
            answerKey = files.filter(p -> p.getFileName().toString().endsWith(".xlsx")).findFirst()
                    .orElseThrow(() -> new IllegalStateException("사진 폴더에 정답지(.xlsx)가 없습니다: " + dir));
        }

        List<Measured> rows = new ArrayList<>();
        for (Answer a : readAnswers(answerKey)) {
            Path photo = dir.resolve(a.fileName());
            if (!Files.exists(photo)) {
                System.out.println("사진 없음, 건너뜀: " + a.fileName());
                continue;
            }
            BufferedImage uploaded = asUploaded(ImageIO.read(photo.toFile()));
            rows.add(new Measured(a, PhotoQuality.sharpness(uploaded)));
        }
        rows.sort(Comparator.comparingDouble(Measured::sharpness));

        Path out = Path.of("target", "sharpness-survey.csv");
        StringBuilder csv = new StringBuilder("﻿번호,파일명,서류 종류,조건,조건 상세,선명도,판정,정답과 같음\n");
        for (Measured m : rows) {
            Answer a = m.answer();
            csv.append(String.join(",", a.no(), a.fileName(), a.docKind(), a.condition(),
                    "\"" + a.detail().replace("\"", "'") + "\"", String.format("%.1f", m.sharpness()),
                    m.blurry() ? "흐림" : "통과", m.correct() ? "O" : "X")).append('\n');
        }
        Files.writeString(out, csv.toString(), StandardCharsets.UTF_8);

        System.out.println();
        System.out.println("=== 조건별 선명도 (작을수록 흐림) ===");
        System.out.printf("%-10s %4s %10s %10s %10s%n", "조건", "장수", "가장 작음", "가운데", "가장 큼");
        Map<String, List<Double>> byCondition = new LinkedHashMap<>();
        rows.forEach(m -> byCondition.computeIfAbsent(m.answer().condition(), k -> new ArrayList<>()).add(m.sharpness()));
        byCondition.forEach((condition, values) -> {
            values.sort(Double::compare);
            System.out.printf("%-10s %4d %10.1f %10.1f %10.1f%n", condition, values.size(),
                    values.get(0), values.get(values.size() / 2), values.get(values.size() - 1));
        });

        // 정답지 조건이 "흐림"인 사진만 흐림이 정답. 오타·누락·악필 등은 흐림 규칙에 걸리면 안 되는 사진이다
        long blurTotal = rows.stream().filter(m -> m.answer().isBlur()).count();
        long blurCaught = rows.stream().filter(m -> m.answer().isBlur() && m.blurry()).count();
        long otherTotal = rows.size() - blurTotal;
        long otherWronglyBlocked = rows.stream().filter(m -> !m.answer().isBlur() && m.blurry()).count();
        System.out.println();
        System.out.printf("=== 흐림 기준 %d로 판정 ===%n", BLUR_MIN);
        System.out.printf("흐림 사진 %d장 중 걸러냄: %d장 (놓침 %d장)%n", blurTotal, blurCaught, blurTotal - blurCaught);
        System.out.printf("흐림 아닌 사진 %d장 중 잘못 막음: %d장%n", otherTotal, otherWronglyBlocked);
        rows.stream().filter(m -> !m.correct()).forEach(m -> System.out.printf("  틀림: %s %s (조건 %s, 선명도 %.1f)%n",
                m.answer().no(), m.answer().fileName(), m.answer().condition(), m.sharpness()));
        System.out.println("사진별 결과(선명도 작은 순): " + out.toAbsolutePath());
    }

    /** 정비원 화면이 올리는 것과 같게: 긴 변 1600px로 줄이고 JPEG 85%로 다시 저장(frontend/src/lib/image.ts) */
    static BufferedImage asUploaded(BufferedImage original) throws IOException {
        return ImageIO.read(new ByteArrayInputStream(jpeg85(PhotoQuality.shrink(original))));
    }

    /** 정비원 화면과 같은 JPEG 85% */
    static byte[] jpeg85(BufferedImage img) throws IOException {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (MemoryCacheImageOutputStream stream = new MemoryCacheImageOutputStream(bytes)) {
            writer.setOutput(stream);
            ImageWriteParam param = writer.getDefaultWriteParam();
            param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            param.setCompressionQuality(0.85f);
            writer.write(null, new IIOImage(toRgb(img), null, null), param);
        } finally {
            writer.dispose();
        }
        return bytes.toByteArray();
    }

    private static BufferedImage toRgb(BufferedImage img) {
        if (img.getType() == BufferedImage.TYPE_INT_RGB) {
            return img;
        }
        BufferedImage rgb = new BufferedImage(img.getWidth(), img.getHeight(), BufferedImage.TYPE_INT_RGB);
        rgb.getGraphics().drawImage(img, 0, 0, null);
        return rgb;
    }

    /** 정답지 "서류 목록" 시트: 번호, 파일명, 서류 종류, …, 조건, 조건 상세 */
    private static List<Answer> readAnswers(Path xlsx) throws IOException {
        List<Answer> answers = new ArrayList<>();
        DataFormatter fmt = new DataFormatter();
        try (InputStream in = Files.newInputStream(xlsx); Workbook wb = WorkbookFactory.create(in)) {
            Sheet sheet = wb.getSheet("서류 목록");
            if (sheet == null) {
                throw new IllegalStateException("정답지에 '서류 목록' 시트가 없습니다: " + xlsx);
            }
            Row header = sheet.getRow(0);
            Map<String, Integer> col = new LinkedHashMap<>();
            for (int i = 0; i < header.getLastCellNum(); i++) {
                col.put(fmt.formatCellValue(header.getCell(i)).trim(), i);
            }
            for (int r = 1; r <= sheet.getLastRowNum(); r++) {
                Row row = sheet.getRow(r);
                if (row == null) {
                    continue;
                }
                String fileName = fmt.formatCellValue(row.getCell(col.get("파일명"))).trim();
                if (fileName.isEmpty()) {
                    continue;
                }
                answers.add(new Answer(fmt.formatCellValue(row.getCell(col.get("번호"))).trim(), fileName,
                        fmt.formatCellValue(row.getCell(col.get("서류 종류"))).trim(),
                        fmt.formatCellValue(row.getCell(col.get("조건"))).trim(),
                        fmt.formatCellValue(row.getCell(col.get("조건 상세"))).trim()));
            }
        }
        return answers;
    }

    private record Answer(String no, String fileName, String docKind, String condition, String detail) {
        boolean isBlur() {
            return "흐림".equals(condition);
        }
    }

    private record Measured(Answer answer, double sharpness) {
        boolean blurry() {
            return sharpness < BLUR_MIN;
        }

        /** 판정이 정답지와 같은가: 흐림 사진은 흐림으로, 나머지는 통과로 */
        boolean correct() {
            return blurry() == answer.isBlur();
        }
    }
}
