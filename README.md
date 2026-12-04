# Even Maps AWS Lambda

Even G2의 카카오 API 길찾기에서 도보·대중교통·자전거 경로와 배경 지도 요청을 중계하는 AWS Lambda입니다. 카카오 요청을 처리하는 `src/api/`와 `src/lib/`는 [기존 Vercel 서버 59ccc23](https://github.com/gornoba/even-maps/tree/59ccc23a45caf29f076a330e50784347976db92b)의 파일을 그대로 사용합니다. `src/handler.js`가 AWS Function URL의 이벤트와 HTTP 요청·응답을 변환합니다.

| API | 결과 |
| --- | --- |
| `POST /api/routes` | 도보·대중교통·자전거 경로 JSON |
| `POST /api/static-map` | 256×256 PNG |
| `GET /api/routes` | 키 없이 연결 확인 가능. HTTP 405와 `{"error":"POST 요청을 사용하세요."}` 반환 |
| `OPTIONS /api/routes`, `OPTIONS /api/static-map` | 브라우저 사전 요청에 HTTP 204와 CORS 헤더 반환 |

두 POST 요청의 본문과 `Authorization: KakaoAK <REST API 키>` 헤더는 [기존 중계 API 명세](https://github.com/gornoba/even-maps/blob/59ccc23a45caf29f076a330e50784347976db92b/README.md)를 따릅니다. 카카오 키는 각 요청의 인증에만 사용합니다. DB나 사용자가 설정할 서버 환경변수는 필요 없습니다.

## 배포용 YAML 만들기

Node.js 24에서 실행합니다.

```sh
npm ci
npm test
```

`npm test`가 먼저 `npm run build`로 `dist/even-maps-lambda.yaml`을 만든 뒤 API와 실제 YAML에 들어간 코드를 테스트합니다. 배포 파일만 다시 만들려면 `npm run build`를 실행합니다.

## AWS 서울에 배포하기

1. AWS 콘솔에서 **아시아 태평양(서울) `ap-northeast-2`**을 선택합니다.
2. CloudFormation에서 **스택 생성 → 새 리소스 사용(표준) → 템플릿 파일 업로드**로 들어가 `dist/even-maps-lambda.yaml`을 올립니다.
3. 스택 이름에 `even-maps-lambda`를 입력합니다. 생성 화면에서 템플릿의 IAM 역할 권한을 확인한 뒤 제출합니다.
4. 상태가 `CREATE_COMPLETE`가 되면 **Outputs → FunctionUrl**의 주소를 복사합니다. 그 주소 뒤에 `/api/routes`를 붙여 GET으로 조회하면 접속 상태를 확인할 수 있습니다. [CloudFormation 콘솔 배포](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/cfn-console-create-stack.html)

Function URL은 인터넷에서 호출할 수 있고 요청마다 카카오 키로 업스트림을 인증합니다. Function URL 호출에 대한 AWS 사용량은 배포한 계정에 잡힙니다. Even 앱에서 쓰려면 해당 HTTPS 주소가 앱의 네트워크 허용 목록에 등록되어 있어야 합니다. [AWS Function URL 접근 제어](https://docs.aws.amazon.com/lambda/latest/dg/urls-auth.html)
