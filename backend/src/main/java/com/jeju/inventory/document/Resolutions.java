package com.jeju.inventory.document;

import com.jeju.inventory.resolve.CodeResolver;
import com.jeju.inventory.resolve.MasterSnapshotLoader;
import com.jeju.inventory.resolve.ResolveInput;
import com.jeju.inventory.resolve.ResolveResult;

/** 문서·품목에서 코드 결정 입력을 만드는 도우미. 입고는 거래처, 출고는 차량을 쓴다. */
final class Resolutions {

    private Resolutions() {
    }

    static ResolveResult fresh(CodeResolver resolver, Document doc, DocumentItem item) {
        return resolver.resolve(input(doc, item));
    }

    static ResolveInput input(Document doc, DocumentItem item) {
        return new ResolveInput(doc.getDirection(), item.getRawName(), item.getRawPartNo(),
                doc.getVendor() == null ? null : doc.getVendor().getId(),
                MasterSnapshotLoader.toInfo(doc.getVehicle()));
    }

    static ResolveResult forKind(CodeResolver resolver, Document doc, long kindId) {
        return resolver.selectCodeForKind(kindId, doc.getDirection(), MasterSnapshotLoader.toInfo(doc.getVehicle()));
    }
}
