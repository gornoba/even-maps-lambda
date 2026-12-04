import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { deflateSync, crc32 } from 'node:zlib'
import { parse } from 'yaml'
import { handler } from '../src/handler.js'

const routesPath = '/api/routes'
const mapPath = '/api/static-map'
const key = 'KakaoAK example-test-key'
const coordinates = { start_x: 127.1112, start_y: 37.3948, end_x: 127.1263, end_y: 37.4199 }
const mapInput = { lng: 127.1112, lat: 37.3948, level: 3 }
const makeEvent = (rawPath, method, headers = {}) => ({
  version: '2.0',
  rawPath,
  rawQueryString: '',
  requestContext: { http: { method, path: rawPath } },
  headers,
  isBase64Encoded: false,
})

function post(path, body) {
  return {
    ...makeEvent(path, 'POST', { authorization: key, 'content-type': 'application/json' }),
    body: JSON.stringify(body),
  }
}

function pngChunk(type, data) {
  const name = Buffer.from(type, 'ascii')
  const chunk = Buffer.alloc(data.length + 12)
  chunk.writeUInt32BE(data.length)
  name.copy(chunk, 4)
  data.copy(chunk, 8)
  chunk.writeUInt32BE(crc32(Buffer.concat([name, data])), chunk.length - 4)
  return chunk
}

function makeMapPng() {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(256, 0)
  header.writeUInt32BE(256, 4)
  header[8] = 8
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(Buffer.alloc(257 * 256))),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

test('키 없는 연결 확인과 사전 요청은 카카오를 호출하지 않는다', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', () => assert.fail('카카오 요청이 없어야 한다'))
  const probe = await handler(makeEvent(routesPath, 'GET'))
  assert.equal(probe.statusCode, 405)
  assert.deepEqual(JSON.parse(probe.body), { error: 'POST 요청을 사용하세요.' })
  assert.equal(probe.headers.allow, 'POST, OPTIONS')
  for (const path of [routesPath, mapPath]) {
    const preflight = await handler(makeEvent(path, 'OPTIONS', {
      origin: 'http://127.0.0.1:5173',
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'authorization,content-type',
    }))
    assert.equal(preflight.statusCode, 204)
    assert.equal(preflight.body, '')
    assert.equal(preflight.headers['access-control-allow-origin'], '*')
    assert.equal(preflight.headers['access-control-allow-headers'], 'Authorization, Content-Type')
  }
  assert.equal(upstream.mock.callCount(), 0)
})

for (const [mode, routeMode, response] of [
  ['walk', 'SHORTEST', { status: 'OK', route: { legs: [] } }],
  ['publictraffic', null, { status: 'OK', routes: [] }],
  ['bicycle', 'BIKE_ONLY', { status: 'OK', route: { legs: [] } }],
]) {
  test(`${mode} 경로 요청과 JSON 응답이 Function URL을 왕복한다`, async (t) => {
    const upstream = t.mock.method(globalThis, 'fetch', async () => Response.json(response))
    const event = post(routesPath, { ...coordinates, mode })
    if (mode === 'bicycle') {
      event.body = Buffer.from(event.body).toString('base64')
      event.isBase64Encoded = true
    }
    const result = await handler(event)
    assert.equal(result.statusCode, 200)
    assert.equal(result.isBase64Encoded, false)
    assert.deepEqual(JSON.parse(result.body), response)
    assert.equal(result.headers['cache-control'], 'no-store')
    assert.equal(upstream.mock.callCount(), 1)
    const [url, options] = upstream.mock.calls[0].arguments
    assert.equal(url.origin, 'https://dapi.kakao.com')
    assert.equal(url.pathname, `/v2/routing/${mode}`)
    assert.equal(url.searchParams.get('route_mode'), routeMode)
    for (const [field, value] of Object.entries(coordinates)) {
      assert.equal(url.searchParams.get(field), String(value))
    }
    assert.equal(options.headers.Authorization, key)
    assert.equal(options.redirect, 'error')
    assert.ok(!url.href.includes('example-test-key'))
  })
}

test('256×256 PNG 바이트와 이미지 헤더를 그대로 전달한다', async (t) => {
  const image = makeMapPng()
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response(image, {
    headers: { 'Content-Type': 'image/png' },
  }))
  const result = await handler(post(mapPath, mapInput))
  assert.equal(result.statusCode, 200)
  assert.equal(result.isBase64Encoded, true)
  assert.equal(result.headers['content-type'], 'image/png')
  assert.equal(result.headers['cache-control'], 'no-store')
  assert.deepEqual(Buffer.from(result.body, 'base64'), image)
  const [url] = upstream.mock.calls[0].arguments
  assert.equal(url.href.split('?')[0], 'https://dapi.kakao.com/v2/maps/staticmap')
  assert.equal(url.searchParams.get('size'), '256x256')
  assert.equal(url.searchParams.get('center'), '127.1112,37.3948')
  assert.equal(url.searchParams.get('lv'), '3')
})

test('미지원 경로와 잘못된 입력에서는 카카오를 호출하지 않는다', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', () => assert.fail('카카오 요청이 없어야 한다'))
  const route = post(routesPath, { ...coordinates, mode: 'walk' })
  const cases = [
    [makeEvent('/api/health', 'GET'), 404],
    [post('/forward', { url: 'https://example.test' }), 404],
    [{ ...route, headers: { 'content-type': 'application/json' } }, 401],
    [{ ...route, headers: { ...route.headers, 'content-type': 'text/plain' } }, 415],
    [{ ...route, body: '{' }, 400],
    [post(routesPath, { ...coordinates, mode: 'car' }), 400],
    [post(routesPath, { ...coordinates, start_x: 181, mode: 'walk' }), 400],
    [post(mapPath, { ...mapInput, level: 16 }), 400],
  ]
  for (const [event, status] of cases) {
    const result = await handler(event)
    assert.equal(result.statusCode, status, `${event.rawPath}에서 HTTP ${status}`)
    assert.equal(result.headers['access-control-allow-origin'], '*')
  }
  assert.equal(upstream.mock.callCount(), 0)
})

test('카카오 오류와 시간 초과를 구분하고 키를 응답에 넣지 않는다', async (t) => {
  const upstream = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ code: -10, message: key }, { status: 429 }))
  const route = post(routesPath, { ...coordinates, mode: 'walk' })
  const limit = await handler(route)
  assert.equal(limit.statusCode, 429)
  assert.equal(JSON.parse(limit.body).code, -10)
  assert.ok(!limit.body.includes(key))
  upstream.mock.mockImplementation(async () => { throw new DOMException('timeout', 'TimeoutError') })
  assert.equal((await handler(route)).statusCode, 504)
  assert.equal((await handler(post(mapPath, mapInput))).statusCode, 504)
  upstream.mock.mockImplementation(async () => { throw new TypeError('fetch failed') })
  assert.equal((await handler(route)).statusCode, 502)
  upstream.mock.mockImplementation(async () => new Response('invalid PNG', {
    headers: { 'Content-Type': 'image/png' },
  }))
  assert.equal((await handler(post(mapPath, mapInput))).statusCode, 502)
})

test('배포용 YAML은 입력값 없이 함수 하나를 호출하는 IAM 사용자를 만들 수 있다', async () => {
  const template = parse(await readFile(new URL('../dist/even-maps-lambda.yaml', import.meta.url), 'utf8'))
  const resources = template.Resources
  assert.equal(template.Parameters, undefined, '스택을 생성할 때 CloudShell 암호나 사용자 ARN을 요구하면 안 된다')
  assert.equal(resources.InvokeRole, undefined)
  const user = resources.InvokeUser
  assert.equal(user.Type, 'AWS::IAM::User')
  assert.deepEqual(user.Properties, { Policies: [{
    PolicyName: 'InvokeEvenMaps',
    PolicyDocument: {
      Version: '2012-10-17',
      Statement: [{
        Effect: 'Allow', Action: 'lambda:InvokeFunction', Resource: { 'Fn::GetAtt': ['RelayFunction', 'Arn'] },
      }],
    },
  }] })
  assert.equal(Object.values(resources).some(resource => resource.Type === 'AWS::IAM::AccessKey'), false)
  assert.deepEqual(Object.keys(template.Outputs).sort(), ['FunctionArn', 'InvokeUserName'])
  assert.deepEqual(template.Outputs.FunctionArn.Value, { 'Fn::GetAtt': ['RelayFunction', 'Arn'] })
  assert.deepEqual(template.Outputs.InvokeUserName.Value, { Ref: 'InvokeUser' })
})

test('배포용 YAML의 번들이 로컬 HTTP에서 연결 확인, 경로, 지도를 제공한다', { timeout: 5000 }, async (t) => {
  const template = parse(await readFile(new URL('../dist/even-maps-lambda.yaml', import.meta.url), 'utf8'))
  const resources = template.Resources
  const functionProperties = resources.RelayFunction.Properties
  assert.equal(functionProperties.Runtime, 'nodejs24.x')
  assert.equal(functionProperties.Handler, 'index.handler')
  assert.equal(functionProperties.Environment, undefined)
  assert.equal(resources.RelayFunctionUrl.Properties.AuthType, 'AWS_IAM', '새 배포는 IAM 인증을 사용해야 한다')
  assert.equal(resources.RelayFunctionUrl.Properties.Cors, undefined)
  assert.equal(Object.values(resources).some(resource =>
    resource.Type === 'AWS::Lambda::Permission' && resource.Properties.Principal === '*'), false)
  const temporaryDirectory = await mkdtemp(join(tmpdir(), 'even-maps-lambda-test-'))
  t.after(() => rm(temporaryDirectory, { recursive: true, force: true }))
  const bundlePath = join(temporaryDirectory, 'index.js')
  await writeFile(bundlePath, functionProperties.Code.ZipFile)
  const { default: lambda } = await import(pathToFileURL(bundlePath))

  const httpFetch = globalThis.fetch
  const image = makeMapPng()
  const upstream = t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url.origin, 'https://dapi.kakao.com')
    if (url.pathname === '/v2/routing/walk') return Response.json({ status: 'OK', route: {} })
    assert.equal(url.pathname, '/v2/maps/staticmap')
    return new Response(image, { headers: { 'Content-Type': 'image/png' } })
  })

  const server = createServer(async (request, response) => {
    try {
      const chunks = []
      for await (const chunk of request) chunks.push(chunk)
      const event = makeEvent(request.url, request.method, request.headers)
      if (chunks.length) event.body = Buffer.concat(chunks).toString('utf8')
      const result = await lambda.handler(event)
      const body = result.isBase64Encoded ? Buffer.from(result.body, 'base64') : result.body
      response.writeHead(result.statusCode, result.headers).end(body)
    } catch (error) {
      response.writeHead(500).end(error.message)
    }
  })
  t.after(() => new Promise(resolve => server.close(resolve)))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = `http://127.0.0.1:${server.address().port}`

  const probe = await httpFetch(origin + routesPath)
  assert.equal(probe.status, 405)
  assert.deepEqual(await probe.json(), { error: 'POST 요청을 사용하세요.' })
  const preflight = await httpFetch(origin + mapPath, { method: 'OPTIONS' })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*')
  assert.equal(upstream.mock.callCount(), 0)

  const mapRequest = post(mapPath, mapInput)
  const map = await httpFetch(origin + mapPath, { method: 'POST', headers: mapRequest.headers, body: mapRequest.body })
  assert.equal(map.status, 200)
  assert.equal(map.headers.get('content-type'), 'image/png')
  assert.deepEqual(Buffer.from(await map.arrayBuffer()), image)

  const walking = post(routesPath, { ...coordinates, mode: 'walk' })
  const route = await httpFetch(origin + routesPath, { method: 'POST', headers: walking.headers, body: walking.body })
  assert.equal(route.status, 200)
  assert.deepEqual(await route.json(), { status: 'OK', route: {} })
  assert.equal(upstream.mock.callCount(), 2)
})
