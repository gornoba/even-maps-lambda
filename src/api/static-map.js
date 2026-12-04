import { fetchKakao, jsonResponse, readKakaoRequest, responseHeaders } from '../lib/kakao.js'

const imageSize = 256
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

export default {
  async fetch(request) {
    const { response, authorization, body } = await readKakaoRequest(request)
    if (response) return response

    const { lng, lat, level } = body ?? {}
    if (!Number.isFinite(lng) || Math.abs(lng) > 180 || !Number.isFinite(lat) || Math.abs(lat) > 90) {
      return jsonResponse({ error: 'WGS84 경도(lng)와 위도(lat)를 숫자로 입력하세요.' }, 400)
    }
    if (!Number.isInteger(level) || level < 1 || level > 15) {
      return jsonResponse({ error: '지도 레벨(level)을 1부터 15 사이의 정수로 입력하세요.' }, 400)
    }

    const url = new URL('https://dapi.kakao.com/v2/maps/staticmap')
    url.search = new URLSearchParams({
      center: `${lng},${lat}`, lv: String(level), size: `${imageSize}x${imageSize}`,
      scale: '1', format: 'png', coord: 'WGS84', logo_pos: 'BOTTOM_RIGHT',
    })

    try {
      const upstream = await fetchKakao(url, authorization, request.signal)
      if (!upstream.ok) {
        const error = { error: '카카오 지도 요청이 거절되었습니다.' }
        // Kakao error text can echo the credential. Pass only its numeric code.
        if (upstream.headers.get('Content-Type')?.includes('application/json')) {
          const data = await upstream.json()
          if (Number.isInteger(data?.code)) error.code = data.code
        }
        return jsonResponse(error, upstream.status >= 400 ? upstream.status : 502)
      }
      if (upstream.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'image/png') {
        return jsonResponse({ error: '카카오에서 PNG 지도 이미지를 받지 못했습니다.' }, 502)
      }
      const image = Buffer.from(await upstream.arrayBuffer())
      // The phone projects route coordinates on this exact pixel grid.
      if (image.length < 33 || !image.subarray(0, 8).equals(pngSignature) ||
          image.toString('ascii', 12, 16) !== 'IHDR' ||
          image.readUInt32BE(16) !== imageSize || image.readUInt32BE(20) !== imageSize) {
        return jsonResponse({ error: '카카오 지도 이미지의 형식이나 크기가 잘못되었습니다.' }, 502)
      }
      return new Response(image, { headers: { ...responseHeaders, 'Content-Type': 'image/png' } })
    } catch (error) {
      if (error.name === 'TimeoutError') {
        return jsonResponse({ error: '카카오 지도 요청 시간이 초과되었습니다.' }, 504)
      }
      return jsonResponse({ error: '카카오 지도 이미지를 가져오지 못했습니다.' }, 502)
    }
  },
}
