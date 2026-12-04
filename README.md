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
2. GitHub에서 장기 액세스 키용 배포 파일을 받습니다. [`even-maps-lambda.yaml` 다운로드](https://github.com/gornoba/even-maps-lambda/releases/download/v0.3.0/even-maps-lambda.yaml)
3. **CloudFormation → 스택 생성 → 템플릿 파일 업로드**에서 YAML을 올립니다. 스택 이름은 `even-maps-lambda`로 입력합니다. [CloudFormation 콘솔 배포](https://docs.aws.amazon.com/ko_kr/AWSCloudFormation/latest/UserGuide/cfn-console-create-stack.html)
4. IAM 리소스 생성 확인 항목을 체크하고 스택을 제출합니다. 스택이 Lambda 함수와 그 함수 하나만 호출할 수 있는 IAM 사용자를 생성합니다.
5. `CREATE_COMPLETE`가 되면 **출력** 탭의 **키** 열에서 `FunctionArn`과 `InvokeUserName`을 찾습니다. `FunctionArn` 행의 **값**을 복사합니다. 아래는 ARN 형식 예시입니다.

```text
arn:aws:lambda:ap-northeast-2:123456789012:function:even-maps-lambda-RelayFunction-Ab12Cd34Ef56
```

## 액세스 키를 발급하고 앱 연결하기

1. AWS 콘솔에서 **IAM → 사용자**로 가서 스택 출력의 `InvokeUserName` 값과 같은 이름의 사용자를 엽니다.
2. **보안 자격 증명 → 액세스 키 생성 → 기타**를 선택해 키를 발급합니다. 발급 화면에서 **Access Key ID**와 **Secret Access Key**를 확인합니다. [AWS 액세스 키 발급 안내](https://docs.aws.amazon.com/IAM/latest/UserGuide/access-keys-admin-managed.html)
3. 앱에서 카카오 REST API 키를 입력하고 **서버 만들기 → AWS Lambda**를 선택합니다. **Lambda 함수 ARN**에 `FunctionArn` 값을 붙여넣고, 발급받은 두 키를 해당 입력란에 넣습니다. **연결 확인 → 저장하고 시작**을 누릅니다.

## 소스에서 배포용 YAML 만들기

Node.js 24에서 실행합니다.

```sh
npm ci
npm test
```

`npm test`가 먼저 `npm run build`로 `dist/even-maps-lambda.yaml`을 만든 뒤 API와 YAML에 포함된 코드를 테스트합니다. 배포 파일만 다시 만들려면 `npm run build`를 실행합니다.
