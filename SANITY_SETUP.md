# Sanity CMS 설정 가이드

H Remodeling 웹사이트의 포트폴리오 콘텐츠를 외부에서 관리하기 위한 Sanity CMS 설정 가이드입니다.

> **이미 연결된 프로젝트가 있습니다.** Project ID `q4uhy5zv`, dataset `production`이 `src/sanity/env.ts`에 기본값으로 들어 있어 환경변수 없이도 동작합니다. 1~2번은 다른 Sanity 프로젝트로 바꿀 때만 필요합니다.

## 🚚 기존 시공 사례 옮기기 (최초 1회)

```bash
npm run sanity:migrate:check   # 점검만 하고 아무것도 쓰지 않음
npx sanity login               # 편집 권한이 있는 Sanity 계정으로 로그인
npm run sanity:migrate         # 사진과 3개 언어 문구 업로드
```

- **이전 전**: 사이트는 `src/data/projects.ts`의 기존 시공 사례를 보여줍니다. Studio에서 추가한 프로젝트는 아직 표시되지 않습니다.
- **이전 후**: 사이트는 Sanity의 시공 사례만 보여줍니다. 이후에는 Studio에서만 수정하세요.
- 모든 시공 사례는 한 번에 등록됩니다. 중간에 실패하면 사이트는 바뀌지 않으며, 다시 실행해도 됩니다.
- 시공 사례 외의 사진(메인 배경, 서비스, About, 로고)은 계속 `public/images/`에서 관리합니다.

## 📋 목차

1. [Sanity 프로젝트 생성](#1-sanity-프로젝트-생성)
2. [환경변수 설정](#2-환경변수-설정)
3. [팀원 초대 (인증)](#3-팀원-초대-인증)
4. [Studio 접속](#4-studio-접속)
5. [콘텐츠 추가](#5-콘텐츠-추가)
6. [CORS 설정](#6-cors-설정)

---

## 1. Sanity 프로젝트 생성

### 1.1 Sanity 계정 생성
1. [sanity.io](https://www.sanity.io/) 접속
2. **Get Started** 클릭
3. Google, GitHub, 또는 이메일로 회원가입

### 1.2 새 프로젝트 생성
1. [manage.sanity.io](https://www.sanity.io/manage) 접속
2. **Create new project** 클릭
3. 프로젝트 이름 입력: `H Remodeling Portfolio`
4. **Create project** 클릭

### 1.3 Project ID 확인
1. 생성된 프로젝트 선택
2. **Settings** > **API** 탭
3. **Project ID** 복사 (예: `abc123xyz`)

---

## 2. 환경변수 설정

`.env.local` 파일에 다음 값을 설정하세요:

```env
NEXT_PUBLIC_SANITY_PROJECT_ID=your-project-id  # 복사한 Project ID
NEXT_PUBLIC_SANITY_DATASET=production          # 기본값 유지
```

---

## 3. 팀원 초대 (인증)

**중요**: Sanity Studio는 기본적으로 프로젝트에 초대된 사용자만 접근할 수 있습니다.

### 3.1 팀원 초대하기
1. [manage.sanity.io](https://www.sanity.io/manage)에서 프로젝트 선택
2. **Members** 탭 클릭
3. **Invite member** 클릭
4. 이메일 주소 입력
5. 역할 선택:
   - **Administrator**: 모든 권한 (프로젝트 설정 포함)
   - **Editor**: 콘텐츠 편집 권한
   - **Viewer**: 읽기 전용

### 3.2 인증 방식
- 초대된 사용자는 Sanity 계정으로 로그인해야 Studio에 접근 가능
- `/studio` 접속 시 자동으로 Sanity 로그인 페이지로 리다이렉트
- 로그인하지 않은 사용자는 콘텐츠를 볼 수 없음

---

## 4. Studio 접속

### 4.1 로컬 개발 환경
```bash
npm run dev
```
브라우저에서 `http://localhost:3000/studio` 접속

### 4.2 프로덕션 환경
배포 후 `https://your-domain.com/studio` 접속

### 4.3 로그인 화면
- 처음 접속 시 Sanity 로그인 화면이 표시됨
- Google, GitHub, 또는 이메일로 로그인
- 프로젝트에 초대된 계정만 접근 가능

---

## 5. 콘텐츠 추가

### 5.1 프로젝트 추가하기
1. Studio 접속 후 좌측 메뉴에서 **Project** 클릭
2. 우측 상단 **+** 버튼 클릭
3. 필드 입력:
   - **Title**: 영어, 한국어, 중국어 제목 입력
   - **Slug**: URL 슬러그 (자동 생성 가능)
   - **Category**: kitchen, bathroom, flooring, decking 중 선택
   - **Location**: 위치 (예: Bethesda, MD)
   - **Main Image**: 대표 이미지 업로드
   - **Gallery**: 추가 이미지들 업로드 (대표 이미지는 다시 넣지 않기)
   - **Display Order**: 숫자가 작을수록 먼저 표시 (0 = 맨 앞)
   - **Published**: 체크하면 웹사이트에 표시
4. 우측 하단 **Publish** 버튼 클릭 (보통 1~2분 안에 반영, 재배포 불필요)

### 5.2 다국어 콘텐츠
각 텍스트 필드에는 3개 언어 탭이 있습니다:
- **en**: English (필수)
- **ko**: 한국어
- **zh**: 中文

### 5.3 이미지 업로드
- 드래그 앤 드롭으로 이미지 업로드
- 자동으로 Sanity CDN에 저장
- 이미지 크롭 및 핫스팟 설정 가능

---

## 6. CORS 설정

프로덕션 배포 시 CORS 설정이 필요합니다.

### 6.1 CORS 설정하기
1. [manage.sanity.io](https://www.sanity.io/manage)에서 프로젝트 선택
2. **Settings** > **API** 탭
3. **CORS origins** 섹션에서 **Add CORS origin**
4. 도메인 추가:
   - `http://localhost:3000` (개발)
   - `https://your-domain.com` (프로덕션)
   - `https://www.your-domain.com` (프로덕션 www)
5. **Allow credentials** 체크

---

## 📁 파일 구조

```
src/
├── sanity/
│   ├── env.ts             # Project ID, dataset
│   ├── migration.ts       # 이전 완료 표시 ID
│   ├── schemas/           # Sanity 스키마 정의
│   │   ├── index.ts
│   │   ├── project.ts     # 프로젝트 스키마
│   │   └── projectCategory.ts  # 현재 사용하지 않음
│   └── lib/
│       ├── client.ts      # Sanity 클라이언트
│       ├── queries.ts     # GROQ 쿼리
│       └── fetch.ts       # 데이터 fetch 함수
├── lib/
│   └── portfolio.ts       # 페이지에서 사용하는 시공 사례 데이터
├── app/
│   └── studio/            # Sanity Studio
│       └── [[...tool]]/
│           ├── page.tsx
│           └── layout.tsx
```

---

## 🔒 보안 정보

1. **인증**: Sanity 계정 + 프로젝트 멤버십 필요
2. **CORS**: 허용된 도메인만 API 접근 가능
3. **API Token**: 읽기 전용 공개 접근 (CDN 사용)
4. **환경변수**: Project ID는 공개해도 안전 (읽기 전용)

---

## 💡 팁

### 캐싱
- 60초가 지난 뒤 첫 방문이 들어오면 새 데이터로 갱신 (ISR)
- Sanity에 장애가 생기면 마지막으로 정상 생성된 페이지를 계속 표시
- CDN을 통해 빠른 이미지 로딩

### 이미지 최적화
```typescript
import { getImageUrl } from '@/sanity/lib/client';

// Studio에서 설정한 크롭이 적용된 WebP URL 생성
getImageUrl(image)
```

### 다국어 텍스트
```typescript
import { getLocalizedText } from '@/sanity/lib/fetch';

// 현재 locale에 맞는 텍스트 가져오기
const title = getLocalizedText(project.title, locale, 'Default Title');
```

---

## ❓ 자주 묻는 질문

### Q: 누가 콘텐츠를 편집할 수 있나요?
A: Sanity 프로젝트에 초대된 팀원만 가능합니다. [팀원 초대](#3-팀원-초대-인증) 섹션 참고.

### Q: 로그인하지 않은 사용자가 Studio에 접근하면?
A: Sanity 로그인 페이지로 리다이렉트됩니다. 프로젝트 멤버가 아니면 접근 불가.

### Q: 무료로 사용할 수 있나요?
A: 네, Sanity 무료 플랜으로 충분합니다:
- 10,000 문서
- 5GB 저장소
- 500k API 요청/월
- 무제한 언어

### Q: 이미지는 어디에 저장되나요?
A: Sanity CDN에 자동 저장됩니다. 별도의 이미지 호스팅이 필요 없습니다.
