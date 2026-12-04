import { fetchKakao, jsonResponse, readKakaoRequest } from '../lib/kakao.js'

// 첫 번째 옵션은 앱에서 비교 화면에 보여 줄 대표 경로다.
const routeOptions = {
  walk: ['SHORTEST', 'BROAD_FIRST', 'ACCESSIBLE'],
  bicycle: ['BIKE_ONLY', 'SHORTEST', 'ACCESSIBLE'],
  publictraffic: [],
}
const coordinateLimits = { start_x: 180, start_y: 90, end_x: 180, end_y: 90 }

export default {
  async fetch(request) {
    const { response, authorization, body } = await readKakaoRequest(request)
    if (response) return response
    if (typeof body?.mode !== 'string' || !Object.hasOwn(routeOptions, body.mode)) {
      return jsonResponse({ error: 'mode는 walk, publictraffic, bicycle 중 하나여야 합니다.' }, 400)
    }

    const kakaoUrl = new URL('/v2/routing/' + body.mode, 'https://dapi.kakao.com')
    for (const [field, limit] of Object.entries(coordinateLimits)) {
      const value = body[field]
      if (!Number.isFinite(value) || Math.abs(value) > limit) {
        return jsonResponse({ error: `${field}에 -${limit}부터 ${limit} 사이의 숫자를 입력하세요.` }, 400)
      }
      kakaoUrl.searchParams.set(field, String(value))
    }

    const options = routeOptions[body.mode]
    const routeMode = body.route_mode === undefined ? options[0] : body.route_mode
    if (routeMode !== undefined) {
      if (!options.includes(routeMode)) {
        return jsonResponse({ error: '해당 이동수단이 지원하지 않는 route_mode입니다.' }, 400)
      }
      kakaoUrl.searchParams.set('route_mode', routeMode)
    }

    try {
      const upstream = await fetchKakao(kakaoUrl, authorization, request.signal)
      const data = await upstream.json()
      if (!upstream.ok) {
        // 인증 오류 메시지에는 사용자가 전송한 키가 포함될 수 있다.
        const error = { error: '카카오 API 요청이 거절되었습니다.' }
        if (Number.isInteger(data?.code)) error.code = data.code
        return jsonResponse(error, upstream.status)
      }
      if (typeof data?.status !== 'string') {
        return jsonResponse({ error: '카카오 경로 응답에 status가 없습니다.' }, 502)
      }
      return jsonResponse(data, upstream.status)
    } catch (error) {
      if (error.name === 'TimeoutError') {
        return jsonResponse({ error: '카카오 경로 조회 시간이 초과되었습니다.' }, 504)
      }
      return jsonResponse({ error: '카카오 경로 응답을 가져오지 못했습니다.' }, 502)
    }
  },
}
