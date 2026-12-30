import type { IconName } from '@/components/ui/Icon'
import { formatWon } from '@/lib/format'
import { containerWord, convertedQuantityText, UNIT_KIND_LABEL, unitPriceText } from '@/lib/units'
import type { StatusTone } from '@/styles/theme'
import type { DocumentDetail, DocumentItem } from '@/types/domain'

export interface Reason {
  /** ok: 근거, warn: 경고만, bad: 승인을 막음 */
  tone: 'ok' | 'warn' | 'bad'
  text: string
}

/** 은/는, 을/를처럼 받침에 따라 조사를 고름(한글이 아니면 앞의 것) */
function josa(word: string, withFinal: string, withoutFinal: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00
  if (code < 0 || code > 11171) return withFinal
  return code % 28 === 0 ? withoutFinal : withFinal
}

const q = (s: string) => `‘${s}’`

/** 오일류의 단위를 관리팀이 골라야 하는 까닭 */
function oilUnitText(item: DocumentItem, isIn: boolean) {
  const stock = item.stockUnit
  const word = containerWord(item)
  if (isIn && !item.rawUnit?.trim())
    return (
      `서류에 단위가 없어 ${item.unitFactor === 1 ? `${stock}로` : `${word}으로`} 봤는데 단가가 직전 입고와 크게 달라요. ` +
      `서류를 보고 ${stock}인지 통·드럼인지 골라 주세요.`
    )
  if (!isIn && item.unit === 'CONTAINER')
    return (
      `쓴 양이 ${q(item.rawUnit ?? word)}으로 적혀 몇 ${stock}인지 알 수 없어요. ` +
      `다 썼으면 ‘통·드럼’을, 아니면 ‘${stock}’을 고르고 쓴 양을 넣어 주세요.`
    )
  return (
    `재고를 ${stock}로 세는 부품인데 서류의 수량이 ${stock}인지 통·드럼인지 알 수 없어요` +
    `${item.rawUnit ? ` (적힌 단위 ${q(item.rawUnit)})` : ''}. 서류를 보고 단위를 골라 주세요.`
  )
}

/**
 * 줄 하나의 판단 근거를 문장으로 풀어 씀(PRD 7장 마-3, 시안 결정 12/14).
 * 매핑방법 → 확인 항목 → 단가 비교 순서.
 */
export function reasonsOf(item: DocumentItem, doc: DocumentDetail): Reason[] {
  const isIn = doc.direction === 'IN'
  const raw = item.rawName
  const kind = item.partKind
  const code = item.partCode ? `${item.partName} (${item.partCode})` : null
  const plate = doc.vehicleId ? doc.plateNo : null
  const out: Reason[] = []

  if (item.notPart) {
    return [{ tone: 'ok', text: '부품 아님으로 표시해 재고와 승인 검사에서 뺐어요.' }]
  }

  switch (item.mappingMethod) {
    case 'PART_NO_MATCH':
      out.push({
        tone: 'ok',
        text: `서류의 품번 ${q(item.rawPartNo ?? '')}이 표준코드 ${code ?? ''}의 품번과 같아 자동으로 연결했어요.`,
      })
      break
    case 'REGISTERED_MATCH':
      out.push({ tone: 'ok', text: `${q(raw)}${josa(raw, '은', '는')} 등록된 별칭이라 부품종류 ${q(kind ?? '-')}로 찾았어요.` })
      if (code) out.push({ tone: 'ok', text: `이 종류의 코드가 하나라 ${code}로 정했어요.` })
      break
    case 'REGISTERED_WITH_VEHICLE':
      out.push({ tone: 'ok', text: `${q(raw)}${josa(raw, '은', '는')} 등록된 별칭이라 부품종류 ${q(kind ?? '-')}로 찾았어요.` })
      if (code) out.push({ tone: 'ok', text: `차량(${plate ?? '-'})의 차종에 맞는 코드 ${code}를 골랐어요.` })
      break
    case 'AI_APPROVED':
      out.push({ tone: 'ok', text: `관리팀이 AI가 추천한 부품종류 ${q(kind ?? '-')}를 승인했어요.` })
      break
    case 'MANAGER_SELECTED':
      out.push({ tone: 'ok', text: `관리팀이 ${code ?? '표준코드'}를 직접 골랐어요.` })
      break
    case 'CANDIDATE_REQUIRED': {
      const n = item.candidates.length
      out.push({
        tone: 'bad',
        text: n === 1
          ? `${q(kind ?? '-')} 종류의 코드가 하나 있어요. 맞는지 보고 골라 주세요.`
          : isIn
          ? `입고 서류에는 차종이 없고, ${q(kind ?? '-')} 종류의 코드가 ${n}개라 하나를 골라야 해요.`
          : `차량(${plate ?? '-'})에 맞는 ${q(kind ?? '-')} 코드가 ${n}개라 하나를 골라야 해요.`,
      })
      break
    }
    case 'AI_RECOMMENDED':
      out.push({
        tone: 'bad',
        text: `${q(raw)}${josa(raw, '은', '는')} 등록되지 않은 표기예요. AI가 ${item.recommendations.map(q).join(', ')}${josa(item.recommendations.at(-1) ?? '', '을', '를')} 추천했어요. 맞으면 승인해 주세요.`,
      })
      break
    case 'NO_RECOMMENDATION':
      out.push({
        tone: 'bad',
        text: `${q(raw)}${josa(raw, '은', '는')} 등록되지 않은 표기이고 AI 추천도 없어요. 부품종류를 직접 골라 주세요.`,
      })
      break
    case 'UNREGISTERED':
      out.push({ tone: 'bad', text: `${q(raw)}${josa(raw, '은', '는')} 등록되지 않은 표기예요. 부품종류를 골라 주세요.` })
      break
    case 'VEHICLE_UNKNOWN':
      out.push({
        tone: 'bad',
        text: '차량을 확인하지 못해 차종에 맞는 코드를 고를 수 없어요. 먼저 ‘기본 정보 수정’에서 차량을 정해 주세요.',
      })
      break
    case 'NO_TYPE_CODE':
      out.push({
        tone: 'bad',
        text: `차량(${plate ?? '-'})의 차종에 맞는 ${q(kind ?? '-')} 코드가 기준 정보에 없어요. 다른 코드를 직접 찾아 골라 주세요.`,
      })
      break
    case 'READ_FAILED':
      out.push({ tone: 'bad', text: '이 줄을 읽지 못했어요. 서류를 보고 직접 고쳐 주세요.' })
      break
  }

  const codes = new Set(item.checkCodes)
  if (codes.has('CODE_MISSING') && !out.some((r) => r.tone === 'bad'))
    out.push({ tone: 'bad', text: '표준코드가 아직 정해지지 않았어요.' })
  if (codes.has('QUANTITY_MISSING')) out.push({ tone: 'bad', text: '수량을 읽지 못했어요. 서류를 보고 넣어 주세요.' })
  if (codes.has('PRICE_MISSING')) out.push({ tone: 'bad', text: '단가를 읽지 못했어요. 서류를 보고 넣어 주세요.' })

  const converted = convertedQuantityText(item)
  const price = isIn && item.unitPrice != null ? `, ${unitPriceText(item)}` : ''
  if (codes.has('UNIT_CHECK_REQUIRED'))
    out.push({
      tone: 'bad',
      text: item.stockUnit
        ? oilUnitText(item, isIn)
        : `1SET가 ${item.unitsPerSet}개인 부품인데 서류의 수량이 SET인지 낱개인지 알 수 없어요` +
          `${item.rawUnit ? ` (적힌 단위 ${q(item.rawUnit)})` : ''}. 서류를 보고 단위를 골라 주세요.`,
    })
  else if (converted)
    out.push({
      tone: 'ok',
      text: item.stockUnit
        ? `재고를 ${item.stockUnit}로 세는 부품이라 바꿨어요. ${converted}${price}`
        : `1SET가 ${item.unitsPerSet}개라 낱개로 바꿨어요. ${converted}${price}`,
    })

  // 직전 입고 단가와 비교(입고만). 기준을 넘으면 경고
  if (isIn && item.referencePrice && item.unitPrice != null) {
    const diff = item.priceDiffPercent ?? ((item.unitPrice - item.referencePrice) / item.referencePrice) * 100
    const rounded = Math.round(diff * 10) / 10
    const sign = rounded > 0 ? '+' : ''
    const tol = doc.priceTolerancePercent
    out.push({
      tone: codes.has('PRICE_DEVIATION') ? 'warn' : 'ok',
      text:
        // 부가세 포함 서류면 서버가 직전 단가에도 부가세를 더해 줌(같은 기준으로 비교)
        `직전 입고 단가 ${formatWon(item.referencePrice)}${doc.vatIncluded ? '(부가세 포함)' : ''} 대비 ${sign}${rounded}%` +
        (tol != null ? ` (경고 기준 ${tol}%)` : ''),
    })
  } else if (codes.has('PRICE_DEVIATION')) {
    out.push({ tone: 'warn', text: '직전 입고 단가와 차이가 커요. 서류의 단가를 다시 확인해 주세요.' })
  }

  // 위에서 문장으로 풀지 않은 서버 경고는 이름 그대로 붙임
  const known = new Set(['단가 오차'])
  for (const w of item.warnings) if (!known.has(w)) out.push({ tone: 'warn', text: w })

  return out
}

/** 확인 칸 표시: 이 줄에서 무엇을 해야 하는지 */
/**
 * 확인 열에 쓰는 상태. 색(tone)은 승인을 막는지(빨강)·경고만인지(주황)·문제없는지(초록)를,
 * 아이콘은 무엇을 해야 하는지를 나타냄. 글자(label)는 툴팁으로 보임.
 */
export function lineStatusOf(item: DocumentItem): { tone: StatusTone; icon: IconName; label: string } {
  if (item.notPart) return { tone: 'neutral', icon: 'minusCircle', label: '부품 아님' }
  const codes = new Set(item.checkCodes)
  if (item.issue) {
    switch (item.mappingMethod) {
      case 'CANDIDATE_REQUIRED':
        return { tone: 'danger', icon: 'list', label: '후보 중에서 코드 고르기' }
      case 'AI_RECOMMENDED':
        return { tone: 'danger', icon: 'sparkle', label: 'AI 추천 확인' }
      case 'NO_RECOMMENDATION':
      case 'UNREGISTERED':
        return { tone: 'danger', icon: 'search', label: '추천 없음 · 코드 직접 찾기' }
      case 'VEHICLE_UNKNOWN':
      case 'NO_TYPE_CODE':
        return { tone: 'danger', icon: 'bus', label: item.issue }
      case 'READ_FAILED':
        return { tone: 'danger', icon: 'image', label: '읽기 실패 · 서류 보고 직접 입력' }
    }
    if (codes.has('QUANTITY_MISSING') || codes.has('PRICE_MISSING'))
      return { tone: 'danger', icon: 'edit', label: item.issue }
    if (codes.has('UNIT_CHECK_REQUIRED')) return { tone: 'danger', icon: 'edit', label: `단위 고르기 · ${item.unitChoices.map((u) => UNIT_KIND_LABEL[u]).join(' 또는 ')}` }
    return { tone: 'danger', icon: 'alertCircle', label: item.issue }
  }
  if (item.warnings.length > 0) {
    const priceGap = codes.has('PRICE_DEVIATION') || item.warnings.includes('단가 오차')
    return { tone: 'warning', icon: priceGap ? 'chart' : 'alert', label: item.warnings.join(' · ') }
  }
  return { tone: 'success', icon: 'check', label: '확인할 것 없음' }
}
