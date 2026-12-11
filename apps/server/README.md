# 클라우드 서버

라이브러리를 내려주고, Claude로 프리셋 초안을 만들고, 스킬 평가와 공개 스킬별 좋아요를 기록한다. Node 22 이상과 Postgres가 필요하다. 번들 하나(`dist/server.cjs`)로 돈다.

## 환경 변수

| 이름                    | 필수   | 기본값      | 뜻                                                         |
| ----------------------- | ------ | ----------- | ---------------------------------------------------------- |
| `DATABASE_URL`          | 예     |             | Postgres 주소                                              |
| `ANTHROPIC_API_KEY`     | 예     |             | Claude API 키                                              |
| `CLAUDE_MODEL`          | 예     |             | 초안 · 첨삭 · 검토에 쓸 모델 이름                          |
| `IP_SECRET`             | 예     |             | 설치 한도용 IP 해시의 비밀 값(길고 무작위로, 바꾸지 말 것) |
| `PORT`                  | 아니오 | `8787`      | 듣는 포트                                                  |
| `HOST`                  | 아니오 | `127.0.0.1` | 듣는 주소. 앞에 둘 HTTPS 프록시만 붙게 한다                |
| `TRUST_PROXY`           | 아니오 | 꺼짐        | `1`이면 `X-Forwarded-For`의 맨 오른쪽 값을 IP로 쓴다       |
| `INSTALLS_PER_IP_DAY`   | 아니오 | `20`        | IP 하나가 하루에 받을 수 있는 설치 키 수                   |
| `REVISIONS_PER_KEY_DAY` | 아니오 | `100`       | 키 하나의 하루 첨삭 · 검토 합계                            |
| `DRAFTS_PER_KEY_DAY`    | 아니오 | `30`        | 키 하나의 하루 초안 수                                     |
| `LLM_TOKENS_PER_DAY`    | 아니오 | `2000000`   | 서버 전체의 하루 LLM 토큰                                  |

리버스 프록시(HTTPS) 뒤에 두면 `TRUST_PROXY=1`이 꼭 있어야 한다. 없으면 모든 요청이 프록시의 IP로 보여 `INSTALLS_PER_IP_DAY`가 모든 설치를 합친 한도가 된다. `X-Forwarded-For`는 맨 오른쪽 값 하나만 믿으므로 프록시는 꼭 하나만 둔다.

## 로컬 실행

1. Postgres에 빈 DB를 만든다.
2. `apps/server/.env`에 위 변수를 적는다(커밋되지 않는다).
3. `pnpm --filter @cubespace/server build`
4. `node --env-file=apps/server/.env apps/server/dist/server.cjs migrate`
5. 같은 명령에서 `migrate`를 빼고 실행한다.

## 큐브 LED 아카이브

3번 마이그레이션은 `cube_led_archive`에 큐브 윗면의 기본 장면, 등록·앱 아이콘, AI와 배터리 상태 표시를 저장한다. `scene`은 펌웨어에서 교체할 수 있는 장면 번호이고, `source`는 원본 저장소와 커밋이다. 번호가 없는 표시도 `id`로 조회할 수 있다. 예를 들어 흔들기는 다음 쿼리로 확인한다.

```sql
select name, jsonb_array_length(animation->'frames') as frames from cube_led_archive where scene = 25;
```

`animation.images`의 각 그림은 RGB 색, 밝기(0~255), 8×8 비트 마스크를 가진 층으로 구성된다. 마스크의 맨 왼쪽 비트가 좌상단 픽셀이다. `frames`는 [밀리초, 그림 인덱스, 공통 밝기] 순서다. `loop`가 꺼져 있으면 마지막 그림을 유지한다. 단일 고정 그림의 1ms는 장면의 실제 노출 시간과 독립적이다. 저장 값은 큐브의 회전·출력 밝기 제한을 적용하기 전 기준이다.

배터리 경고는 기존 그림 위에 겹치는 `overlay`다. AI 작업 효과의 `iconLevel`은 기존 아이콘에 적용하는 [밀리초, 밝기] 목록이다. 착지의 `landingTint`는 놓인 뒤 상태의 눈 색으로 바뀌는 부분을 지정한다. DB와 화면은 같은 [펌웨어 원본 데이터](../../packages/protocol/src/cube-led-v1.json)를 사용한다.

4번 마이그레이션은 51개 앱의 컬러 8×8 도안을 추가한다. 서버는 시작할 때 이 도안을 읽어 `GET /library`의 `appIcons`에 싣는다. 이때 기존 보관본 72개(흰색 앱 아이콘 6개 포함)와 합쳐 123개가 된다. 컬러 도안은 `app-rgb-v1/<앱 이름>`으로 조회한다. 원본은 [app-icons-v1.json](../../packages/protocol/src/app-icons-v1.json)이다.

7번 마이그레이션은 실제 아이콘을 대조해 교정한 도안 37개를 `app-rgb-v2/<앱 이름>`으로 추가한다. 이때 아카이브에는 총 160개가 남고, 서버는 이름별 최신 컬러 도안 51개를 제공한다. 8번 마이그레이션은 제공된 매듭 로고에서 만든 ChatGPT 도안 한 건을 추가한다. [원본과 전후 비교](../../docs/app-icon-audit.md)

```sql
select name, animation from cube_led_archive where id = 'app-rgb-v1/Chrome';
```

## 프리셋 추천 스킬

서버는 시작할 때 `skill_archive_selection`에 선정된 스킬을 `skill_archive`의 원문과 배포 명세의 고정 커밋·패키지 해시에 대조한다. 일치한 스킬을 앱 라이브러리와 초안 추천에 제공한다. 선정표 변경은 서버를 다시 시작할 때 반영된다. `skill_archive` · `skill_archive_selection` 표가 없는 설치(운영 DB)에서는 표 대신 레포 파일을 기준으로 한다. 번들 스킬과, `archive-releases.json` 중 id가 `docs/skill-archive-selection.json`에 있는 스킬을 각자의 고정 커밋 · 패키지 해시 그대로 공개하고, 선정 파일에 없는 공개 항목은 숨긴다(기존 프리셋 참조 보존). 철회는 파일에서 빼거나 `state: "revoked"`로 바꿔 다시 배포한다.

선정의 기준은 `docs/skill-archive-selection.json`과 `apps/server/library/archive-releases.json`이다. 서버는 시작할 때 `skill_archive_selection`을 이 파일들과 같게 맞춘다(없는 선정은 지운다). 스킬을 철회하려면 DB를 고치지 말고 이 파일들을 고쳐 다시 배포한다.

## AI 기본 지침

앱의 지침 보관함은 기존 설치 키로 인증해 `POST /guides`를 호출한다. `pnpm --filter @cubespace/server build` 후 `pnpm --filter @cubespace/server migrate`를 실행하면 PostgreSQL에 `guides` 테이블이 생긴다.

지침 이름과 Markdown 본문은 처음 저장할 때 비공개다. 작성자가 공유하면 다른 설치의 인기 목록에 표시될 수 있다. 같은 설치의 가져오기는 한 번만 집계되며, 가져온 사본을 편집하거나 원본 공유를 해제해도 이미 가져간 내용은 유지된다. 개인 보관함의 소유권은 설치 키에 연결된다.

## 공개 스킬 좋아요

앱은 기존 설치 키로 인증해 `POST /skill-likes`에 현재 좋아하는 공개 스킬 ID의 JSON 배열을 보낸다. 빈 배열은 해당 설치의 표를 모두 회수한다. 서버는 등록된 공개 스킬만 반영하고, 스킬 ID별 전체 설치의 표 수를 JSON 객체로 돌려준다. 집계에 없는 공개 스킬은 0표다. 네트워크가 복구되면 앱은 기기에 남긴 최신 선택을 다시 보낸다.

기존 DB는 새 서버를 시작하기 전에 위 로컬 실행 절차의 `migrate` 명령으로 `skill_likes` 표를 추가한다.

## Postgres 시험

시험은 이름이 무작위인 임시 스키마 하나만 만들고 끝나면 그것만 지운다.

```
CUBESPACE_PG_URL=postgres://사용자:비밀번호@localhost:5432/cubespace_test pnpm --filter @cubespace/server test
```

## AWS 서울에 첫 서버 준비

[CloudFormation 템플릿](deploy/ec2.yaml)은 기존 VPC에 EC2 한 대, 보안 그룹, 고정 공인 IPv4 한 개를 만든다. Node와 PostgreSQL은 같은 호스트에서 실행한다. 템플릿의 범위는 호스트 생성까지다.

### 서울 t4g.small 생성 지침

**완료 기준**은 내 PC의 CubeSpace로 프리셋 초안을 한 번 만들고, EC2에서 같은 요청이 성공한 것을 확인하는 것이다. 로컬에서 서버 번들을 빌드한 뒤 서울 리전의 Amazon Linux 2023에 설치한다. 아래 명령 앞의 **개발 PC**, **CloudShell**, **EC2**를 보고 실행 위치를 구분한다. 각 단계의 확인 결과가 맞으면 다음으로 넘어간다.

| 시작 전에 준비할 것                           | 어디에 사용하는가                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AWS 계정과 콘솔 로그인                        | 계정이 처음이면 AWS 가입과 결제수단 등록을 마치고 MFA를 설정한다. 배포 담당자는 CloudFormation·EC2·S3와 해당 인스턴스 역할을 사용할 권한이 필요하다.                                                                                                                                                                                                                                                                                  |
| 개발 PC의 이 저장소, Node.js 22.13 이상, pnpm | PC에서 서버 파일을 빌드하고 나중에 앱을 실행한다.                                                                                                                                                                                                                                                                                                                                                                                     |
| 선택 사항인 API 도메인                        | 예를 들어 소유한 도메인이 `mycompany.kr`이면 `api.mycompany.kr`을 쓸 수 있다. 아래의 `api.example.com`은 모두 실제 이름으로 바꾼다. 고정 공인 IP를 사용할 때는 8단계의 IP 설정을 따른다.                                                                                                                                                                                                                                              |
| Claude API를 사용할 Anthropic 계정            | [Claude Console](https://platform.claude.com/)에서 API 결제 상태를 확인하고 워크스페이스의 **API Keys → Create Key**로 키를 발급한다. 모델 목록에서 해당 계정이 사용할 수 있고 구조화된 출력을 지원하는 모델 ID를 기록한다. 키는 6단계에서만 입력한다. [모델 목록](https://platform.claude.com/docs/en/about-claude/models/overview) · [구조화된 출력 지원](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) |

**예상 비용**은 월 730시간 기준 EC2 **$15.18** + 암호화 gp3 30GB **$2.74** + 공인 IPv4 한 개 **$3.65**로 약 **$21.57**이다. 일반 EBS 스냅샷은 저장된 GB당 월 $0.05이며, S3·전송량·DNS·도메인·세금·Claude 사용료는 별도다. EC2 중지 후에도 디스크와 할당된 IPv4는 과금된다. **Billing and Cost Management → Budgets → Create budget**에서 월 비용 예산과 알림 이메일을 설정할 수 있다. 알림을 받아도 리소스는 계속 실행된다. [서울 단가표, 2026-12-08 게시본 기준](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/ap-northeast-2/index.csv) · [IPv4 요금](https://aws.amazon.com/vpc/pricing/)

#### 1. 콘솔에 넣을 값 준비

| 입력란            | 선택하거나 복사할 값                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 스택 이름         | 예시 `cubespace-api-small`                                                                                                                   |
| `InstanceType`    | `t4g.small` (2 GiB)                                                                                                                          |
| `VpcId`           | 서울 리전에서 사용할 VPC ID (`vpc-…`)                                                                                                        |
| `PublicSubnet`    | 해당 VPC의 퍼블릭 서브넷 ID (`subnet-…`). **VPC → 서브넷 → 라우팅 테이블**에서 `0.0.0.0/0`의 대상이 인터넷 게이트웨이(`igw-…`)인지 확인한다. |
| `InstanceProfile` | Session Manager 접속용 EC2 인스턴스 프로파일의 **이름**                                                                                      |
| `ImageId`         | 아래 조회 결과로 나온 서울 리전 Amazon Linux 2023 arm64 이미지 ID (`ami-…`)                                                                  |

인스턴스 크레딧은 Standard로 설정되어 CPU 크레딧이 소진되면 기준 성능으로 돌아간다. 보안 그룹은 외부 TCP 80·443만 허용한다. 관리자 접속에는 Session Manager를 사용한다.

**VPC를 처음 고르는 경우** 콘솔 오른쪽 위를 **아시아 태평양(서울)**로 바꾼다. **VPC → 내 VPC**에서 기본 VPC를 찾고 **서브넷**에서 그 VPC ID로 필터링한다. 기본 VPC가 없고 이 계정에서 새 기본 네트워크를 만들기로 했다면 **내 VPC → 작업 → 기본 VPC 생성**을 선택한 뒤 생성된 서브넷의 라우팅을 위 표대로 확인한다. 조직에서 관리하는 계정은 배정받은 퍼블릭 서브넷을 사용한다. [AWS 기본 VPC](https://docs.aws.amazon.com/vpc/latest/userguide/work-with-default-vpc.html)

**인스턴스 프로파일이 없는 경우** 계정 관리자에게 EC2가 사용할 역할을 요청한다. 직접 관리하는 계정에서는 **IAM → 역할 → 역할 생성 → AWS 서비스 → EC2**를 선택하고 `AmazonSSMManagedInstanceCore` 정책을 연결한다. 역할 이름 예시는 `CubeSpaceEc2Ssm`이다. IAM 콘솔에서 이 방식으로 만들면 같은 이름의 인스턴스 프로파일이 생긴다. 스택을 실행하는 주체에는 이 역할을 EC2에 전달할 `iam:PassRole` 권한이 필요하다. [AWS 인스턴스 프로파일 설정](https://docs.aws.amazon.com/systems-manager/latest/userguide/setup-instance-permissions.html)

**AMI ID 조회**는 AWS 콘솔 상단의 CloudShell에서 아래 명령으로 한다. 출력된 ID를 복사해 두면 스택을 갱신할 때도 같은 이미지를 지정할 수 있다. [AWS 공식 AMI 조회](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/finding-an-ami-parameter-store.html)

```sh
aws ssm get-parameter \
  --region ap-northeast-2 \
  --name /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64 \
  --query 'Parameter.Value' --output text
```

#### 2. 템플릿 업로드 및 생성

1. [서울 CloudFormation 콘솔](https://ap-northeast-2.console.aws.amazon.com/cloudformation/home?region=ap-northeast-2)에서 **스택 생성 → 새 리소스 사용(표준) → 기존 템플릿 선택 → 템플릿 파일 업로드**를 선택한다. 파일 선택 창에서 [ec2.yaml](deploy/ec2.yaml)을 올린다.
2. **다음**을 누르고 위 표의 스택 이름과 파라미터 5개를 입력한다. 스택 옵션을 지나 **검토 및 생성 → 변경 세트 생성**을 선택한다. 변경 세트 이름 예시는 `initial-small`이다.
3. 변경 목록에 보안 그룹(`WebGroup`), 시작 템플릿(`HostTemplate`), EC2 한 대(`Server`), 탄력적 IP 한 개(`PublicAddress`)가 모두 **추가(Add)**로 표시되는지 확인한다. 시작 템플릿에는 암호화된 gp3 30GB가 포함된다.
4. 계정·서울 리전·`t4g.small`이 맞으면 **실행 → 변경 세트 실행**을 누른다. 이 단계에서 EC2와 과금 대상 리소스가 생성된다. [AWS 스택 생성 절차](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/cfn-console-create-stack.html)

<details>
<summary>이 문서만 따로 받은 경우 · 업로드할 ec2.yaml 원문</summary>

아래 블록의 내용만 일반 텍스트 파일에 복사해 UTF-8로 `ec2.yaml`이라는 이름으로 저장한다. 저장소를 열어 둔 경우에는 위의 파일을 그대로 쓴다.

```yaml
AWSTemplateFormatVersion: "2010-09-09"
Description: CubeSpace API host in an existing public subnet

Parameters:
  VpcId:
    Type: AWS::EC2::VPC::Id
  PublicSubnet:
    Type: AWS::EC2::Subnet::Id
    Description: Subnet in VpcId with a route to an internet gateway
  InstanceProfile:
    Type: String
    Description: Name of an existing EC2 instance profile for Session Manager
  ImageId:
    Type: AWS::EC2::Image::Id
    Description: Pinned Amazon Linux 2023 arm64 AMI in the target region
  InstanceType:
    Type: String
    Default: t4g.small
    AllowedValues: [t4g.small, t4g.medium]

Resources:
  WebGroup:
    Type: AWS::EC2::SecurityGroup
    Properties:
      GroupDescription: CubeSpace public HTTP and HTTPS
      VpcId: !Ref VpcId
      SecurityGroupIngress:
        - { IpProtocol: tcp, FromPort: 80, ToPort: 80, CidrIp: 0.0.0.0/0 }
        - { IpProtocol: tcp, FromPort: 443, ToPort: 443, CidrIp: 0.0.0.0/0 }

  HostTemplate:
    Type: AWS::EC2::LaunchTemplate
    Properties:
      LaunchTemplateData:
        ImageId: !Ref ImageId
        InstanceType: !Ref InstanceType
        IamInstanceProfile:
          Name: !Ref InstanceProfile
        MetadataOptions:
          HttpTokens: required
          HttpPutResponseHopLimit: 1
        CreditSpecification:
          CpuCredits: standard
        NetworkInterfaces:
          - DeviceIndex: 0
            AssociatePublicIpAddress: false
            SubnetId: !Ref PublicSubnet
            Groups: [!Ref WebGroup]
        BlockDeviceMappings:
          - DeviceName: /dev/xvda
            Ebs:
              VolumeType: gp3
              VolumeSize: 30
              Encrypted: true
              DeleteOnTermination: false
        TagSpecifications:
          - ResourceType: volume
            Tags:
              - { Key: Name, Value: !Sub "${AWS::StackName}-data" }
  Server:
    Type: AWS::EC2::Instance
    Properties:
      LaunchTemplate:
        LaunchTemplateId: !Ref HostTemplate
        Version: !GetAtt HostTemplate.LatestVersionNumber
      Tags:
        - { Key: Name, Value: !Ref "AWS::StackName" }
  PublicAddress:
    Type: AWS::EC2::EIP
    Properties:
      Domain: vpc
      InstanceId: !Ref Server

Outputs:
  InstanceId:
    Value: !Ref Server
  PublicIPv4:
    Value: !Ref PublicAddress
```

</details>

#### 3. 생성 완료 확인

1. **CloudFormation → 스택 → 이벤트**에서 스택 상태가 `CREATE_COMPLETE`가 될 때까지 확인한다. 실패하면 이벤트에서 처음 `CREATE_FAILED`가 나온 리소스의 사유를 확인한다.
2. **출력(Outputs)** 탭에서 `InstanceId`와 `PublicIPv4`를 기록한다. **EC2 → 인스턴스**에서 해당 ID의 유형이 `t4g.small`이고 상태 검사를 통과했는지 확인한다.
3. 인스턴스를 선택해 **연결 → Session Manager → 연결**을 누른다. 셸에서 `uname -m`이 `aarch64`를 반환하면 호스트 준비가 끝난다. 접속이 비활성 상태로 지속되면 인스턴스 프로파일, 운영자의 세션 시작 권한, SSM으로 나가는 HTTPS 연결을 확인한다. [Session Manager 접속 조건](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-prerequisites.html)

#### 4. 개발 PC에서 서버를 빌드하고 EC2로 전달

1. **개발 PC**에서 저장소 루트(`package.json`과 `pnpm-lock.yaml`이 있는 폴더)를 연다. 처음에는 Node.js를 설치하고 `npm install -g pnpm@12.10.1`로 이 저장소의 pnpm 버전을 맞춘다. 다음 명령을 차례로 실행한다. 검사 또는 빌드가 실패하면 업로드 전에 해결한다.

   ```sh
   node --version
   pnpm --version
   pnpm install --frozen-lockfile
   pnpm check
   pnpm --filter @cubespace/server build
   node -e "const fs=require('node:fs'), c=require('node:crypto'); console.log(c.createHash('sha256').update(fs.readFileSync('apps/server/dist/server.cjs')).digest('hex'))"
   ```

   마지막 줄에 표시된 **64자리 SHA-256**을 복사한다. 업로드할 파일은 `apps/server/dist/server.cjs` 하나다.

2. **AWS 콘솔 → S3 → 버킷 만들기**에서 서울 리전의 범용 버킷을 만든다. 이름은 전역에서 고유해야 한다. 예를 들어 `cubespace-artifacts-임의의영문숫자`에서 마지막 부분을 고유한 소문자·숫자로 바꾼다. **모든 퍼블릭 액세스 차단**을 켜고 기본 암호화 **SSE-S3**를 선택한다. **버킷 → 객체 → 업로드 → 파일 추가**에서 번들을 올린다. 객체 키가 정확히 `server.cjs`인지 확인한다.
3. **IAM → 역할 → 1단계에서 사용한 EC2 역할 → 권한 추가 → 인라인 정책 생성 → JSON**에서 아래 정책을 붙인다. `YOUR-BUCKET`만 실제 버킷 이름으로 바꾼다. 정책 이름 예시는 `ReadCubeSpaceBundle`이다. 이 권한으로 EC2는 이 파일을 읽을 수 있다. [S3 객체 읽기 권한](https://docs.aws.amazon.com/AmazonS3/latest/userguide/example-policies-s3.html)

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": "s3:GetObject",
         "Resource": "arn:aws:s3:::YOUR-BUCKET/server.cjs"
       }
     ]
   }
   ```

4. **EC2 · Session Manager**에서 `bash`를 실행한다. 아래 두 예시 값을 바꾸고 블록을 실행한다. 이후에도 EC2 명령은 이 Bash 셸에서 진행한다. 재접속한 경우 해당 단계의 변수도 다시 입력한다.

   ```bash
   ARTIFACT_BUCKET='YOUR-BUCKET'
   EXPECTED_SHA='개발 PC에서 복사한 64자리 SHA-256'
   (
     set -eu
     incoming=$(mktemp -d)
     cd "$incoming"
     aws s3api get-object --region ap-northeast-2 --bucket "$ARTIFACT_BUCKET" \
       --key server.cjs server.cjs >/dev/null
     printf '%s  server.cjs\n' "$EXPECTED_SHA" | sha256sum --check
     sudo install -d -m 0755 /opt/cubespace
     sudo install -m 0644 server.cjs /opt/cubespace/server.cjs
   )
   ```

   **확인**은 `server.cjs: OK`다. `AccessDenied`이면 역할·버킷 이름·객체 키 세 곳을 대조한다. 해시 오류이면 PC에서 계산한 값과 업로드한 파일을 다시 확인한다.

#### 5. EC2에 Node와 PostgreSQL 설치

아래는 새 Amazon Linux 2023 호스트 기준이다. PostgreSQL은 같은 이름의 리눅스 계정과 DB 역할을 Unix 소켓에서 인증한다. DB 비밀번호를 따로 보관할 필요가 없다. [Amazon Linux의 Node.js 패키지](https://docs.aws.amazon.com/linux/al2023/ug/nodejs.html) · [PostgreSQL peer 인증](https://www.postgresql.org/docs/16/auth-peer.html)

```bash
(
  set -eu
  sudo dnf install -y nodejs22 postgresql16 postgresql16-server openssl tar gzip
  /usr/bin/node-22 --version
  if ! sudo test -s /var/lib/pgsql/data/PG_VERSION; then
    sudo postgresql-setup --initdb
  fi
  sudo systemctl enable --now postgresql
  pg_isready
  id cubespace >/dev/null 2>&1 || sudo useradd --system --no-create-home --shell /sbin/nologin cubespace
  if ! sudo -u postgres psql -Atqc "SELECT 1 FROM pg_roles WHERE rolname='cubespace'" | grep -qx 1; then
    sudo -u postgres createuser cubespace
  fi
  if ! sudo -u postgres psql -Atqc "SELECT 1 FROM pg_database WHERE datname='cubespace'" | grep -qx 1; then
    sudo -u postgres createdb --owner=cubespace cubespace
  fi
  sudo -u cubespace psql -h /var/run/postgresql -d cubespace -Atc 'SELECT current_user, current_database()'
)
```

**확인**은 Node `v22.x`, PostgreSQL `accepting connections`, 마지막 줄 `cubespace|cubespace`다. 소켓을 찾을 수 없으면 `sudo -u postgres psql -Atc 'SHOW unix_socket_directories'`로 실제 디렉터리를 확인해 위 명령과 아래 `DATABASE_URL` 양쪽에 같은 경로를 사용한다. 인증이 실패하면 `sudo -u postgres psql -Atc 'SHOW hba_file'`이 가리키는 파일의 첫 적용 규칙을 확인한다. 필요한 경우 파일 맨 앞에 이 앱 전용 규칙 `local cubespace cubespace peer`를 추가하고 `sudo systemctl reload postgresql` 후 다시 확인한다.

#### 6. EC2에 서버 설정 저장

첫 설정에서만 아래 블록을 실행한다. **Claude 모델 ID**에는 선택한 모델의 API ID를, **하루 토큰 한도**에는 0 이상의 정수를 입력한다. 예를 들어 `100000`은 시험용 설정이다. `0`이면 AI 요청이 차단된다. 이 한도는 요청을 받기 전에 누적 사용량을 확인하므로 청구액의 절대 상한으로 사용할 수 없다. **API 키**는 마지막 숨김 입력창에서 입력한다. 셸 명령, 채팅, S3 파일에 붙여 넣지 않는다.

```bash
sudo bash <<'CONFIG'
set -eu
umask 077
install -d -m 0700 /etc/cubespace
dest=/etc/cubespace/server.env
if test -e "$dest"; then
  echo '기존 설정이 있습니다. 7단계로 이동하세요.'
  exit 0
fi
read -r -p 'Claude 모델 ID: ' model </dev/tty
read -r -p '하루 토큰 한도: ' tokens </dev/tty
[[ "$model" =~ ^[a-zA-Z0-9._:-]+$ && "$tokens" =~ ^[0-9]+$ ]]
key=$(systemd-ask-password 'Anthropic API key' </dev/tty)
[[ "$key" =~ ^[a-zA-Z0-9_-]+$ ]]
secret=$(openssl rand -hex 32)
tmp=$(mktemp /etc/cubespace/.server.env.XXXXXX)
trap 'rm -f "$tmp"' EXIT
{
  printf '%s\n' 'DATABASE_URL=postgresql:///cubespace?host=/var/run/postgresql&user=cubespace'
  printf 'ANTHROPIC_API_KEY=%s\nCLAUDE_MODEL=%s\n' "$key" "$model"
  printf 'IP_SECRET=%s\nLLM_TOKENS_PER_DAY=%s\n' "$secret" "$tokens"
  printf '%s\n' 'HOST=127.0.0.1' 'PORT=8787' 'TRUST_PROXY=1'
} > "$tmp"
mv "$tmp" "$dest"
stat -c '%U %a %n' "$dest"
CONFIG
```

**확인**은 `root 600 /etc/cubespace/server.env`다. 서비스는 이 파일을 읽고 일반 계정으로 실행된다. 재배포할 때 기존 `IP_SECRET`을 유지한다.

#### 7. EC2에서 서비스 시작 및 내부 확인

```bash
sudo tee /etc/systemd/system/cubespace.service >/dev/null <<'UNIT'
[Unit]
Description=CubeSpace API
Requires=postgresql.service
After=network.target postgresql.service

[Service]
User=cubespace
EnvironmentFile=/etc/cubespace/server.env
ExecStartPre=/usr/bin/node-22 /opt/cubespace/server.cjs migrate
ExecStart=/usr/bin/node-22 /opt/cubespace/server.cjs
Restart=on-failure
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now cubespace
sudo systemctl is-active cubespace
sudo -u cubespace psql -d cubespace -Atc "SELECT to_regclass('installs'), to_regclass('skill_likes')"
curl -fsS http://127.0.0.1:8787/library | node-22 -p 'JSON.parse(require("fs").readFileSync(0,"utf8")).version'
```

**확인**은 `active`, `installs|skill_likes`, 라이브러리 버전 문자열이다. 이 버전을 기록한다. 기동 실패 시 `sudo journalctl -u cubespace -n 30 --no-pager`에서 누락된 설정 이름이나 DB 오류 코드를 확인한다. 서비스 기동 직후 연결이 거절되면 수 초 뒤 위 `curl`을 다시 실행한다.

#### 8. 고정 공인 IP 또는 도메인으로 HTTPS 열기

**도메인이 없을 때**는 CloudFormation 출력 `PublicIPv4`를 사용한다. 7단계의 내부 확인을 마친 EC2의 Session Manager 셸에 [고정 IP용 HTTPS 설정 파일](deploy/ip-https.sh)의 내용 전체를 붙여 넣고, 입력란에 `PublicIPv4` 값을 넣는다. Caddy가 80번 포트로 IP 소유를 검증받고 Let's Encrypt 단기 인증서를 자동 갱신한다. 이때부터 443번 포트에서 CubeSpace API를 공개한다. [Let's Encrypt IP 인증서](https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability/)

`HTTPS OK` 뒤에 7단계와 같은 버전이 표시되면 개발 PC에서 `curl --fail https://실제-PublicIPv4/library`를 실행해 외부 연결도 확인한다. 공개를 중단하려면 EC2에서 `sudo systemctl disable --now cubespace-https`를 실행한다. IP 방식으로 연결했다면 9단계로 이동한다.

**도메인을 사용할 때**는 아래 순서로 진행한다.

1. **도메인의 DNS 관리 콘솔**에서 레코드를 만든다. 예를 들어 관리 영역이 `mycompany.kr`이고 쓸 이름이 `api.mycompany.kr`이면 **종류 A**, **이름 api**, **값은 스택 출력 PublicIPv4**, **TTL 300초**로 저장한다. Route 53을 사용한다면 **호스팅 영역 → 해당 도메인 → 레코드 생성**에서 단순 라우팅, 별칭 끔을 선택한다. 이미 다른 곳에서 DNS를 관리하면 거기에 추가한다. 동일한 이름의 기존 서비스를 바꾸기 전에는 대상을 확인한다. 이 구성은 IPv4로 EC2에 직접 연결하므로 프록시 기능은 끄고 해당 이름에 다른 서버를 가리키는 AAAA 레코드가 없는지 확인한다.
2. **개발 PC**에서 `nslookup api.mycompany.kr`에 실제 도메인을 넣어 조회한다. 출력 주소가 `PublicIPv4`와 같아지면 진행한다. DNS가 아직 반영되지 않았으면 TTL 동안 기다린다.
3. **EC2**에서 Caddy 공식 Linux arm64 릴리스를 설치한다. 이 지침은 2.11.9 배포 파일과 그 SHA-256을 한 쌍으로 고정한다. [Caddy 공식 배포본](https://github.com/caddyserver/caddy/releases/tag/v2.11.9)

   ```bash
   (
     set -eu
     cd "$(mktemp -d)"
     pkg=caddy_2.11.9_linux_arm64.tar.gz
     curl -fSL "https://github.com/caddyserver/caddy/releases/download/v2.11.9/$pkg" -o "$pkg"
     printf '%s  %s\n' 5e377cff994fc9362a6fcf695c53f226cfca3a3ef85bd3a3687cf252d6310165 "$pkg" | sha256sum --check
     tar -xzf "$pkg" caddy
     sudo install -m 0755 caddy /usr/local/bin/caddy
     /usr/local/bin/caddy version
   )
   ```

4. **EC2**에서 아래 첫 줄의 이름을 실제 API 도메인으로 바꾸고 실행한다. Caddy가 인증서를 발급·갱신하며, 받은 요청을 루프백의 앱 서버로 전달한다. [Caddy 자동 HTTPS](https://caddyserver.com/docs/automatic-https)

   ```bash
   API_DOMAIN='api.example.com'
   sudo install -d -m 0755 /etc/caddy
   printf '%s {\n    reverse_proxy 127.0.0.1:8787\n}\n' "$API_DOMAIN" | sudo tee /etc/caddy/Caddyfile >/dev/null
   sudo tee /etc/systemd/system/caddy.service >/dev/null <<'UNIT'
   [Unit]
   Description=CubeSpace HTTPS proxy
   After=network-online.target
   Wants=network-online.target

   [Service]
   DynamicUser=yes
   StateDirectory=caddy
   Environment=XDG_DATA_HOME=/var/lib/caddy
   Environment=XDG_CONFIG_HOME=/var/lib/caddy
   ExecStart=/usr/local/bin/caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
   ExecReload=/usr/local/bin/caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
   AmbientCapabilities=CAP_NET_BIND_SERVICE
   CapabilityBoundingSet=CAP_NET_BIND_SERVICE
   Restart=on-failure

   [Install]
   WantedBy=multi-user.target
   UNIT
   sudo /usr/local/bin/caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
   sudo systemctl daemon-reload
   sudo systemctl enable --now caddy
   sudo systemctl is-active caddy
   ```

5. **개발 PC의 브라우저**에서 `https://실제-API-도메인/library`를 연다. 인증서 경고 없이 JSON이 열리고 `version`이 7단계와 같으며 `frames`, `skills`가 보이면 외부 연결이 완료됐다. 인증서 오류는 DNS와 보안 그룹의 80·443을 확인한 뒤 `sudo journalctl -u caddy -n 30 --no-pager`로 원인을 확인한다. `502`가 나오면 7단계의 내부 요청부터 재확인한다.

#### 9. 개발 PC의 CubeSpace 연결

트레이 메뉴에서 **종료**를 눌러 기존 core까지 종료한다. 아래 예시 주소를 8단계에서 확인한 HTTPS 주소(고정 공인 IP 또는 도메인)로 바꾸고, 저장소 루트에서 사용하는 OS의 명령 하나를 실행한다. 기본 주소에는 `/library`를 붙이지 않는다. 이 설정은 해당 터미널에서 시작한 앱에 적용된다.

**macOS · Linux**

```sh
CUBESPACE_CLOUD_URL='https://api.example.com' pnpm dev
```

**Windows PowerShell**

```powershell
$env:CUBESPACE_CLOUD_URL = 'https://api.example.com'
pnpm dev
```

**앱까지 확인**하려면 EC2에서 `sudo journalctl -fu cubespace`를 열고 앱을 시작한다. 서버 로그에 `GET library 200`이 보이면 앱이 서버에 닿은 것이다. Claude 호출까지 확인할 경우 앱의 프리셋 화면에 민감한 내용이 없는 시험 용도를 한 번 입력해 초안을 만든다. **초안이 표시되고 서버에 `POST drafts 200`이 기록**되면 모델 연결까지 성공이다. 이 시험은 Claude API 사용량을 발생시킨다. 로그 보기는 Ctrl+C로 종료한다.

| 증상                                        | 확인할 곳                                                                                                                                             |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 브라우저에서는 되는데 앱 요청이 보이지 않음 | 기존 core가 종료됐는지, 앱을 시작한 같은 터미널에 실제 HTTPS 기본 주소를 넣었는지 확인한다.                                                           |
| 초안 대신 견본이 보이거나 `POST drafts 502` | 키가 속한 Claude 워크스페이스의 결제 상태, 모델 ID, 구조화된 출력 지원 여부를 확인한다. 설정을 고친 뒤 `sudo systemctl restart cubespace`로 반영한다. |
| `429`                                       | 설치·초안·하루 토큰의 각 제한을 환경 변수 표와 대조한다. 반복 실행도 한도를 사용한다.                                                                 |
| EC2 연결이 끊겼다가 복구됨                  | 서비스의 `systemctl is-active postgresql cubespace caddy` 결과와 외부 `/library` 응답을 다시 확인한다.                                                |

#### 10. 운영 데이터를 받기 전 백업과 복구 확인

1. **EC2 → Elastic Block Store → 볼륨**에서 인스턴스의 루트 볼륨 ID, 가용 영역, 태그 값을 기록한다. 예시 스택의 볼륨 태그는 `Name=cubespace-api-small-data`다. **Lifecycle Manager → 사용자 지정 정책 생성 → EBS 스냅샷 정책**에서 대상 유형을 **볼륨**으로 선택하고 이 태그를 지정한다. 매일 1회, 보존 개수 7개, 실행 역할은 DLM용 기본 역할을 선택하고 정책을 활성화한다. 스케줄의 시간대는 UTC다. 정책이 활성화되고 생성된 스냅샷의 상태가 `Completed`인지 확인한다. 첫 시험을 바로 하려면 해당 볼륨의 **작업 → 스냅샷 생성**으로 수동 스냅샷 하나를 만들 수 있다. 수동 스냅샷은 이 정책의 보존 개수에 포함되지 않는다. [EBS 스냅샷 수명 주기](https://docs.aws.amazon.com/ebs/latest/userguide/snapshot-lifecycle.html)
2. **복구 시험**은 스냅샷 목록에서 완료된 사본을 선택하고 **작업 → 스냅샷에서 볼륨 생성**으로 시작한다. 원본 EC2와 같은 가용 영역을 선택한다. 새 볼륨에 `Name=cubespace-restore-test`를 붙이고 ID를 기록한 뒤 **볼륨 연결**로 기존 EC2에 보조 디스크로 연결한다. 이 사본에는 디스크 비용이 발생한다.
3. **EC2**에서 `lsblk -o NAME,SERIAL,FSTYPE,MOUNTPOINTS`를 실행한다. 새 볼륨 ID와 SERIAL을 대조한다(SERIAL에는 하이픈이 생략될 수 있다). 예를 들어 복원 디스크가 `nvme1n1`이고 그 아래 XFS 파티션이 `nvme1n1p1`일 수 있다. **새 사본의 마운트되지 않은 XFS 파티션**을 확실히 식별한 뒤 아래 첫 줄을 수정한다. 이 시험은 사본에서 별도 PostgreSQL을 Unix 소켓과 포트 55432로 시작한다. 운영 DB는 계속 5432를 쓴다.

   ```bash
   RESTORE_PART='/dev/복원한-XFS-파티션'
   (
     set -eu
     # 기존 마운트나 운영 디스크를 다시 사용하지 않는다.
     test -b "$RESTORE_PART"
     test "$(lsblk -dnro FSTYPE "$RESTORE_PART")" = xfs
     test -z "$(lsblk -dnro MOUNTPOINTS "$RESTORE_PART")"
     if mountpoint -q /mnt/cubespace-restore; then exit 1; fi
     sudo install -d /mnt/cubespace-restore
     sudo mount -t xfs -o nouuid "$RESTORE_PART" /mnt/cubespace-restore
     sudo install -d -o postgres -g postgres -m 0700 /run/cubespace-restore
     copy_data=/mnt/cubespace-restore/var/lib/pgsql/data
     sudo test -s "$copy_data/PG_VERSION"
     # 실행 중 찍은 스냅샷에는 원본 프로세스의 잠금 파일이 남을 수 있다. 사본 경로만 처리한다.
     sudo -u postgres rm -f "$copy_data/postmaster.pid"
     sudo -u postgres pg_ctl -D "$copy_data" -l /run/cubespace-restore/server.log \
       -o "-p 55432 -k /run/cubespace-restore -c listen_addresses='' -c archive_mode=off -c logging_collector=off" -w start
     sudo -u postgres psql -h /run/cubespace-restore -p 55432 -d cubespace \
       -Atc "SELECT to_regclass('installs'), to_regclass('skill_likes')"
     sudo -u postgres pg_ctl -D "$copy_data" -m fast -w stop
     sudo umount /mnt/cubespace-restore
   )
   ```

   **확인**은 사본이 복구를 끝내고 `installs|skill_likes`를 반환하는 것이다. 데이터가 들어간 뒤에는 스냅샷 시점에 알고 있던 레코드나 집계도 비교한다. 명령이 중간에 실패하면 복원용 서버의 `/run/cubespace-restore/server.log`를 확인한다. 별도 서버가 시작된 상태면 위 `pg_ctl … stop`을 같은 사본 경로로 실행한다. 마운트 해제 성공 후 콘솔에서 **복원 시험용 볼륨 ID**를 대조해 분리하고, 보관이 끝난 시험용 볼륨과 수동 스냅샷만 정리한다.

#### 이후 배포와 비용 정리

- 업데이트 전에는 복구 가능한 DB 스냅샷과 현재 번들을 보관한다. EC2에서 `sudo cp -p /opt/cubespace/server.cjs /opt/cubespace/server.previous.cjs`로 직전 판을 보관한 뒤 4단계의 빌드·업로드·해시 확인을 새 번들로 반복한다. `sudo systemctl restart cubespace` 후 7~9단계로 확인한다. 서비스가 시작될 때 필요한 마이그레이션을 적용한다.
- 실패하면 로그를 확인하고 업데이트를 중단한다. 이전 번들이 현재 DB 스키마와 호환될 때만 `sudo install -m 0644 /opt/cubespace/server.previous.cjs /opt/cubespace/server.cjs` 후 서비스를 다시 시작한다. 호환되지 않으면 직전 스냅샷을 별도 볼륨에 복원해 검증하고 전환 시점과 이후 쓰기 데이터 처리 방법을 정한다.
- 시험을 끝내 스택을 삭제할 경우 먼저 데이터 보관 여부를 결정한다. 이 템플릿은 루트 디스크를 보존한다. 스택 삭제 후 볼륨·스냅샷·DLM 정책·S3 번들·할당된 탄력적 IP 목록을 확인하고 필요한 데이터만 보관한다. EC2만 중지하면 디스크와 공인 IPv4 비용이 계속 발생한다.
