# Even Maps AWS Lambda

Even G2의 카카오 API 길찾기에서 도보·대중교통·자전거 경로와 배경 지도 요청을 중계하는 AWS Lambda입니다. 앱은 서울 리전의 공통 Lambda Invoke API에 접속하고, 사용자의 함수 ARN으로 실행할 함수를 지정합니다. 카카오 요청을 처리하는 `src/api/`, `src/lib/`는 [기존 Vercel 서버 59ccc23](https://github.com/gornoba/even-maps/tree/59ccc23a45caf29f076a330e50784347976db92b)의 파일입니다.

| API | 결과 |
| --- | --- |
| `POST /api/routes` | 도보·대중교통·자전거 경로 JSON |
| `POST /api/static-map` | 256×256 PNG |
| `GET /api/routes` | 키 없이 연결 확인 가능. HTTP 405와 `{"error":"POST 요청을 사용하세요."}` 반환 |
| `OPTIONS /api/routes`, `OPTIONS /api/static-map` | 브라우저 사전 요청에 HTTP 204와 CORS 헤더 반환 |

두 POST 요청의 본문과 `Authorization: KakaoAK <REST API 키>` 헤더는 [기존 중계 API 명세](https://github.com/gornoba/even-maps/blob/59ccc23a45caf29f076a330e50784347976db92b/README.md)를 따릅니다. 카카오 키는 각 요청의 인증에만 사용합니다. DB나 사용자가 설정할 서버 환경변수는 필요 없습니다.

## AWS에 가입하고 서버 배포하기

1. AWS에 가입하고 **아시아 태평양(서울) `ap-northeast-2`**을 선택합니다. 결제수단 등록 화면이 나오면 지원 카드를 확인하세요. 개인 길찾기에는 Lambda 무료 제공량으로 대체로 충분하고, 유료 계정에서 그 사용량을 넘기면 요금이 발생할 수 있습니다. [AWS 가입](https://docs.aws.amazon.com/accounts/latest/reference/sign-in-new.html) · [한국 결제수단](https://aws.amazon.com/ko/legal/awsk/) · [Lambda 요금](https://aws.amazon.com/lambda/pricing/)
2. [GitHub 릴리스](https://github.com/gornoba/even-maps-lambda/releases)의 다운로드 목록에서 **`even-maps-lambda.yaml`**을 받습니다.
3. **CloudFormation → 스택 생성 → 템플릿 파일 업로드**에서 YAML을 올립니다. 스택 이름은 `even-maps-lambda`로 입력합니다. [CloudFormation 콘솔 배포](https://docs.aws.amazon.com/ko_kr/AWSCloudFormation/latest/UserGuide/cfn-console-create-stack.html)
4. 스택의 `TrustedPrincipalArn`에 나중에 CloudShell에서 임시 인증을 발급받을 **본인 계정 IAM 사용자 또는 역할의 ARN**을 입력합니다. IAM 콘솔의 **사용자** 또는 **역할** 상세에서 ARN을 찾을 수 있습니다. 이 주체에 스택의 호출용 역할을 맡을 수 있는 `sts:AssumeRole` 권한이 필요합니다. IAM 리소스 생성 확인 항목을 체크하고 스택을 제출합니다.
5. `CREATE_COMPLETE`가 되면 **리소스 → 논리적 ID `RelayFunctionUrl` → 물리적 ID**에서 `arn:aws:lambda:`로 시작하는 값 전체를 복사합니다. 아래는 ARN 형식 예시입니다.

```text
arn:aws:lambda:ap-northeast-2:123456789012:function:even-maps-lambda-RelayFunction-Ab12Cd34Ef56
```

## 임시 AWS 인증을 발급하고 앱 연결하기

1. 스택의 **출력 → `InvokeRoleArn`**을 복사합니다.
2. 스택 생성 때 지정한 IAM 사용자 또는 역할로 로그인하고 AWS CloudShell을 엽니다. 아래의 `<InvokeRoleArn>` 부분에 복사한 값만 넣어 실행합니다. 발급되는 인증은 본인 스택의 함수 하나만 실행할 수 있으며 1시간 후 만료됩니다. [AWS CloudShell](https://docs.aws.amazon.com/cloudshell/latest/userguide/welcome.html) · [AWS STS AssumeRole](https://docs.aws.amazon.com/cli/latest/reference/sts/assume-role.html)

```sh
aws sts assume-role \
  --role-arn '<InvokeRoleArn>' \
  --role-session-name even-maps \
  --duration-seconds 3600 \
  --query Credentials \
  --output json
```

3. 앱에서 **카카오 REST API 키 → 서버 만들기 → AWS Lambda**를 선택합니다. **Lambda 함수 ARN**에는 리소스 탭에서 복사한 함수 ARN을, **임시 AWS 인증**에는 방금 CloudShell에 나온 JSON 전체를 붙여넣습니다. 그 다음 **연결 확인 → 저장하고 시작**을 누릅니다.
4. 앱을 다시 열거나 인증이 만료되면 CloudShell에서 같은 명령으로 갱신합니다. 인증 JSON은 앱의 임시 인증란에만 붙여넣으세요.

## 소스에서 배포용 YAML 만들기

Node.js 24에서 실행합니다.

```sh
npm ci
npm test
```

`npm test`가 먼저 `npm run build`로 `dist/even-maps-lambda.yaml`을 만든 뒤 API와 YAML에 포함된 코드를 테스트합니다. 배포 파일만 다시 만들려면 `npm run build`를 실행합니다.
