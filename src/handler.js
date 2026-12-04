import routes from './api/routes.js'
import staticMap from './api/static-map.js'
import { jsonResponse } from './lib/kakao.js'

const endpoints = new Map([
  ['/api/routes', routes],
  ['/api/static-map', staticMap],
])

export async function handler(event) {
  const endpoint = endpoints.get(event.rawPath)
  if (!endpoint) {
    return toLambdaResponse(jsonResponse({ error: '요청한 API를 찾을 수 없습니다.' }, 404))
  }

  const method = event.requestContext.http.method
  let body
  if (method === 'POST' && event.body != null) {
    body = event.isBase64Encoded ? Buffer.from(event.body, 'base64') : event.body
  }

  // The shared handlers take a Web Request. Its origin is internal to this adapter.
  const request = new Request('https://even-maps.internal' + event.rawPath, {
    method,
    headers: event.headers,
    body,
  })
  const response = await endpoint.fetch(request)
  return toLambdaResponse(response)
}

async function toLambdaResponse(response) {
  const isBase64Encoded = response.headers.get('content-type') === 'image/png'
  const body = isBase64Encoded
    ? Buffer.from(await response.arrayBuffer()).toString('base64')
    : await response.text()
  return {
    statusCode: response.status,
    headers: Object.fromEntries(response.headers),
    body,
    isBase64Encoded,
  }
}
