package com.jeju.inventory.master;

import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.common.TableFiles;
import com.jeju.inventory.common.TimeConfig;
import com.jeju.inventory.common.UploadedFile;
import com.jeju.inventory.master.MasterCsvService.CsvType;
import java.time.Clock;
import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** 기준 정보 CSV(A-16). type: vehicles, vendors, parts, aliases. */
@RestController
@RequestMapping("/api/master/csv/{type}")
@RequiredArgsConstructor
public class MasterCsvController {

    private final MasterCsvService service;
    private final Clock clock;

    @GetMapping
    public ResponseEntity<byte[]> export(@PathVariable String type) {
        CsvType t = CsvType.of(type);
        return TableFiles.csvResponse(t.label() + "_" + LocalDate.ofInstant(clock.instant(), TimeConfig.KST) + ".csv",
                service.export(t));
    }

    /** 반영 전 미리보기. 추가·변경·오류 줄을 돌려주고 DB는 바꾸지 않는다. */
    @PostMapping(value = "/preview", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public MasterCsvService.ImportResult preview(@AuthenticationPrincipal LoginUser me, @PathVariable String type,
                                                 @RequestPart("file") MultipartFile file) {
        UploadedFile f = UploadedFile.of(file);
        return service.importFile(me, CsvType.of(type), f.name(), f.bytes(), false);
    }

    /** 반영. 오류 줄이 하나라도 있으면 applied=false이고 아무것도 바뀌지 않는다. */
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public MasterCsvService.ImportResult apply(@AuthenticationPrincipal LoginUser me, @PathVariable String type,
                                               @RequestPart("file") MultipartFile file) {
        UploadedFile f = UploadedFile.of(file);
        return service.importFile(me, CsvType.of(type), f.name(), f.bytes(), true);
    }
}
