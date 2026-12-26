package com.jeju.inventory.document;

import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * 여러 문서의 금액을 SQL로 더할 때 쓰는 줄별 금액(PRD 7장 마). 결산·대시보드·재고 내역이 같은 식을 써서 숫자가 서로 맞는다.
 * 문서 한 장은 같은 규칙의 {@link Vat}로 계산한다.
 */
@Component
@RequiredArgsConstructor
public class DocumentAmounts {

    /**
     * 서류에 적힌 금액에 부가세가 들어 있는지: 부가세 포함 거래처(DB v4.2)이거나, 문서종류에 부가세 포함 서류 이름(영수증)이
     * 들어 있으면. {@link DocumentChecks#vatIncluded}와 같은 규칙. %1$s는 documents의 별칭, :vatIncludedNames는 vatIncludedNames().
     */
    public static final String VAT_INCLUDED = """
            (EXISTS (SELECT 1 FROM vendors vv WHERE vv.id = %1$s.vendor_id AND vv.vat_included)
             OR EXISTS (SELECT 1 FROM unnest(string_to_array(:vatIncludedNames, ',')) AS n
                        WHERE POSITION(n IN %1$s.doc_type) > 0))""";

    /**
     * 한 줄의 서류에 적힌 금액(수량 × 단가). %1$s는 document_items의 별칭.
     * SET 줄은 SET 단가로 되돌려 원 단위로 맞춘다. {@link DocumentItem#amount}와 같은 규칙
     */
    public static final String WRITTEN = """
            (CASE WHEN %1$s.unit_kind = 'SET' AND %1$s.units_per_set IS NOT NULL
                  THEN ROUND(%1$s.quantity * ROUND(%1$s.unit_price * %1$s.units_per_set) / %1$s.units_per_set)
                  ELSE %1$s.quantity * %1$s.unit_price END)""";

    /**
     * 줄별 금액. written은 서류에 적힌 수량 × 단가, supply는 부가세를 뺀 금액이다.
     * 거래명세서는 단가가 공급가라 둘이 같고, 영수증은 부가세가 이미 들어 있어 11분의 1(원 미만 버림)을 뺀다.
     * 줄마다 따로 버리면 합계가 영수증의 부가세와 어긋나므로, 문서에서 쌓인 금액의 부가세 차이로 줄에 나눈다.
     * 그래서 코드별·거래처별·문서별로 더해도 합계가 같다.
     */
    public static final String AMOUNTS = """
            amounts AS (
                SELECT x.id, x.document_id, x.part_id, x.vat_included, x.written,
                       x.written - CASE WHEN x.vat_included
                                        THEN FLOOR(x.running / 11) - FLOOR((x.running - x.written) / 11)
                                        ELSE 0 END AS supply
                FROM (SELECT di.id, di.document_id, di.part_id, %2$s AS written,
                             %1$s AS vat_included,
                             SUM(COALESCE(%2$s, 0))
                                 OVER (PARTITION BY di.document_id ORDER BY di.line_no, di.id) AS running
                      FROM document_items di JOIN documents vd ON vd.id = di.document_id
                      WHERE di.not_part = false) x
            )""".formatted(VAT_INCLUDED.formatted("vd"), WRITTEN.formatted("di"));

    private final SettingService settings;

    /** AMOUNTS에 넣는 값. 서류 이름에는 쉼표가 들어가지 않는다(설정이 쉼표로 나눈 목록). */
    public String vatIncludedNames() {
        return String.join(",", settings.getList(SettingKey.VAT_INCLUDED_DOC_NAMES));
    }
}
