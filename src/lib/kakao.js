export const responseHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Cache-Control': 'no-store',
}

export function jsonResponse(data, status) {
  return Response.json(data, { status, headers: responseHeaders })
}

export async function readKakaoRequest(request) {
  if (request.method === 'OPTIONS') {
    return { response: new Response(null, { status: 204, headers: responseHeaders }) }
  }
  if (request.method !== 'POST') {
    const response = Response.json({ error: 'POST 요청을 사용하세요.' }, {
      status: 405, headers: { ...responseHeaders, Allow: 'POST, OPTIONS' },
    })
    return { response }
  }

  const authorization = request.headers.get('Authorization')
  if (!authorization || !/^KakaoAK [^\s,]+$/.test(authorization)) {
    return { response: jsonResponse({ error: 'Authorization 헤더에 KakaoAK와 REST API 키가 필요합니다.' }, 401) }
  }
  const contentType = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
  if (contentType !== 'application/json') {
    return { response: jsonResponse({ error: 'Content-Type은 application/json이어야 합니다.' }, 415) }
  }

  let body
  try {
    body = await request.json()
  } catch {
    return { response: jsonResponse({ error: 'JSON 본문을 확인하세요.' }, 400) }
  }
  return { authorization, body }
}

export function fetchKakao(url, authorization, signal) {
  return fetch(url, {
    headers: { Authorization: authorization },
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  })
}
