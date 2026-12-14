/** 긴 변을 maxSide(px)로 줄인 JPEG로 바꿈(PRD M-01: 1600px JPEG 업로드) */
export async function resizeImage(file: File, maxSide = 1600, quality = 0.85): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('이미지를 바꾸지 못했습니다.'))), 'image/jpeg', quality),
  )
}

/**
 * 카메라가 없는 PC 시연용 예시 서류 사진. 백엔드는 사진 없이 등록을 받지 않으므로 캔버스로 한 장 그려서 보냄.
 * (판독은 백엔드 판독 방식 설정을 따름. 시뮬레이션이면 설정의 예시 결과가 나옴)
 */
export function samplePhoto(direction: 'IN' | 'OUT'): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = 900
  canvas.height = 1200
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#111'
  ctx.font = 'bold 48px sans-serif'
  ctx.fillText(direction === 'IN' ? '거래명세서 (예시)' : '정비일지 (예시)', 60, 110)
  ctx.font = '28px sans-serif'
  const lines =
    direction === 'IN'
      ? ['거래처: 예시상사', '품목            수량     단가', '엔진오일 10W30     4    12,000', '오일필터             2     8,500']
      : ['차량번호: 70자 1234', '사용 부품          수량', '엔진오일 10W30      4', '오일필터             1']
  lines.forEach((line, i) => ctx.fillText(line, 60, 220 + i * 60))
  ctx.strokeStyle = '#999'
  ctx.strokeRect(40, 40, canvas.width - 80, canvas.height - 80)
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('예시 사진을 만들지 못했습니다.'))), 'image/jpeg', 0.85),
  )
}
