/**
 * 긴 변을 maxSide(px)로 줄인 JPEG로 바꿈. 이보다 작은 사진은 키우지 않음.
 * 입고는 1600px(PRD M-01), 출고는 손글씨를 더 잘 읽도록 2400px(2026-12-29, 1600~4032px 비교에서 가장 많이 맞음)
 */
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
