---
version: alpha
name: 내 곁의 고양이
description: 창가 책상 위의 고양이와 함께 집중하는 타이머
# 값 시작: node studio/tokens.mjs 가 채운다. 손으로 고치지 않는다
colors:
  primary: "#fff8e9" # 가장 중요한 단추. fill-main 과 같다
  # 글자색: on-dark 는 방과 어두운 판 위, on-light 는 크림색 단추와 종이 위
  text-on-dark: "#fff8e9"
  text-on-dark-soft: "#f1e2cb"
  text-on-light: "#48311d"
  text-on-light-soft: "#766653"
  text-price: "#8a5a2c"
  text-warn: "#8a4a12"
  # 채움: main 은 가장 중요한 단추와 고른 것, cell 은 어두운 판 위의 보통 단추, dark 는 종이 위의 가장 중요한 단추
  fill-main: "#fff8e9"
  fill-white: "#fff"
  fill-cell: "#fff4e01f"
  fill-dark: "#48311d"
  fill-dark-hover: "#5b3f27"
  fill-off: "#cbb9a1"
  # 강조: gold 는 어두운 곳의 아이콘, caramel 은 종이 위의 아이콘과 막대, brick 은 재생과 켜짐
  accent-gold: "#ffd58a"
  accent-caramel: "#b7762a"
  accent-brick: "#b4572b"
  accent-brick-deep: "#a44a20"
  accent-orange: "#d9692a"
  # 비치는 갈색 판
  glass-timer: "#3d2c2257"
  glass-chip: "#392a2073"
  glass-chip-hover: "#322014a6"
  glass-note: "#2b1e148a"
  glass-dock: "#32261dd1"
  glass-panel: "#32261de6"
  glass-scrim: "#21170f66"
  # 종이
  paper-base: "#fffaf1"
  paper-sand: "#f4ead9"
  paper-loading: "#f7e2c0"
  paper-meter: "#8a552a2b"
  # 선
  line-glass: "#fff6e738"
  line-white: "#fff5"
  line-ink: "#48311d44"
  line-paper: "#e5d9ca"
  line-paper-strong: "#d9c9b4"
  line-selected: "#b7865b"
  line-focus: "#ffb258"
  # 서랍 이름표: far 는 코인이 모자란 것, away 는 책상에 나가 있는 것, mine 은 넣어 둔 것
  tag-far: "#e9dcc3"
  tag-far-text: "#6d5a45"
  tag-away: "#cfd2c6"
  tag-away-text: "#4a4f45"
  tag-mine: "#48311de6"
typography:
  caption:
    fontFamily: Pretendard
    fontSize: 12px
    letterSpacing: -0.035em
  small:
    fontFamily: Pretendard
    fontSize: 13px
    letterSpacing: -0.035em
  label:
    fontFamily: Pretendard
    fontSize: 14px
    letterSpacing: -0.035em
  body:
    fontFamily: Pretendard
    fontSize: 15px
    letterSpacing: -0.035em
  lead:
    fontFamily: Pretendard
    fontSize: 16px
    letterSpacing: -0.035em
  title:
    fontFamily: Pretendard
    fontSize: 18px
    letterSpacing: -0.035em
  heading:
    fontFamily: Pretendard
    fontSize: 22px
    letterSpacing: -0.035em
  number:
    fontFamily: Pretendard
    fontSize: 38px
    letterSpacing: -0.035em
  dial:
    fontFamily: Georgia
    fontSize: 52px
  clock-near:
    fontFamily: Georgia
    fontSize: 36px
rounded:
  xs: 5px
  sm: 10px
  md: 14px
  lg: 22px
  panel: 26px
  pill: 60px
spacing:
  space-1: 4px
  space-2: 6px
  space-3: 8px
  space-4: 10px
  space-5: 12px
  space-6: 14px
  space-7: 16px
  space-8: 20px
  space-9: 24px
# 값 끝
---

# UI 원칙

> 초안 (2026-12-30). 원칙은 디자이너가 고르고 고친다. 정한 것은 `정함`, 아직이면 `초안`으로 둔다.

'내 곁의 고양이'의 화면을 새로 만들거나 고칠 때 먼저 읽는다. 소리는 [SOUND.md](SOUND.md), 만드는 차례는 `ui-make` 스킬, 검수는 `ui-review` 스킬에 있다.

**한 줄 방향**: 창가 책상 위의 고양이가 주인공이고, UI는 필요할 때만 조용히 나온다.

## 1. 느낌

> 초안 (2027-01-01). 아래에 딱 맞는 규칙이 없을 때 이것을 보고 고른다.

**쓰는 때**: 공부나 일을 하는 동안 휴대폰을 책상에 세워 둔다. 오래 들여다보는 앱이 아니라, 고개를 들었을 때 잠깐 보는 앱이다.

| 이런 느낌 | 화면에서는 | 이렇게 보이면 안 된다 |
|---|---|---|
| **고요하다** | 집중하는 동안에는 고양이와 시계가 먼저 보인다. 움직이는 것은 방 안의 고양이와 빛이고, UI는 꾸밈으로 움직이지 않는다 | 숫자와 단추가 가득한 관리 화면 |
| **따뜻하다** | 늦은 오후 창가의 빛, 나무와 천, 크림색 종이. 새 색은 이 방에 있을 법한 물건에서 고른다 | 차가운 회색, 형광색, 보라색 그라데이션 |
| **손에 잡힌다** | 물건은 서랍에서 꺼내 책상에 놓는다. 목록으로 보이기 전에 방 안의 물건으로 보일 수 있는지 먼저 본다 | 같은 모양 카드를 줄 세운 가게 |
| **다그치지 않는다** | 쉬거나 그만두어도 나무라지 않는다 | 연속 기록과 빨간 점으로 재촉하는 앱 |

## 2. 할 것과 하지 말 것

> 초안 (2027-01-01). 아래 원칙과 규칙을 한 줄씩 줄였다. 왜 그런지와 지켰는지 보는 법은 `원칙`에 있다.

| 할 것 | 하지 말 것 | 어디서 왔나 |
|---|---|---|
| 크림색으로 채운 단추는 한 화면에 하나만 둔다 | 같은 모양 단추를 여럿 늘어놓는다 | 원칙 1 |
| 안내는 한 장에 한 문장만 적는다 | 한 번에 여러 기능을 설명한다 | 원칙 2 |
| 가장 알고 싶은 숫자 하나만 크게 쓴다 | 뜻이 다른 숫자를 같은 크기로 나란히 둔다 | 원칙 3 |
| 칸의 끝을 한 선에 맞추고, 칸 밖의 글은 2px 안에서 시작한다 | 글을 맞추려고 칸을 판 끝까지 내민다 | 원칙 4 |
| 있는 컴포넌트에서 고른다 | 꾸밈으로 카드, 배지, 반짝임 아이콘을 더한다 | 원칙 5 |
| 가까이 보이는 물건에는 결과 흠을 넣는다 | 질감 없는 도형을 그대로 놓는다 | 원칙 6 |
| 판이 올라오면 방을 그만큼 위로 올린다 | 판으로 고양이를 가린다 | 원칙 7 |
| 아이콘은 24px 칸에 2px 선으로 그린다 | 선과 선을 2px보다 가깝게 붙인다 | 원칙 8 |
| 적어 둔 값만 쓴다 | 비슷한 색이나 크기를 새로 만든다 | 토큰 |
| 무엇을 하면 되는지로 글을 끝낸다 | 고양이를 핑계로 재촉한다 | 글 |

## 3. 원칙

`할 것과 하지 말 것`의 까닭과 확인하는 법이다. 지금까지 되풀이된 문제에서 뽑았다. 느낌이 아니라 확인할 수 있는 말로 적는다.

| # | 되풀이된 문제 | 원칙 | 확인하는 법 | 상태 |
|---|---|---|---|---|
| 1 | 첫 화면에 둥근 단추 여덟 개가 같은 모양으로 놓였다 | **화면마다 가장 중요한 단추는 하나.** 크림색으로 채운 단추는 한 화면에 하나만 두고, 나머지는 배경에 가라앉힌다 | 찍은 화면을 흐리게 보았을 때 가장 먼저 보이는 것이 할 일인가 | 초안 |
| 2 | 안내 한 덩어리에 일곱 기능을 209자로 적었다 | **한 번에 하나만 말한다.** 안내는 한 장에 한 문장까지. 더 필요하면 장을 나누거나 그 기능을 처음 쓰는 자리로 옮긴다 | 문장을 센다 | 초안 |
| 3 | 뜻이 다른 숫자 셋을 같은 크기 칸에 담았다 | **숫자도 하나만 크게.** 그 화면에서 가장 알고 싶은 숫자를 고르고, 나머지는 작은 글로 붙인다 | 가장 큰 숫자가 몇 개인가 | 초안 |
| 4 | 글이 둥근 칸보다 튀어나와 보였고, 글을 맞추려고 칸을 내밀었더니 판 끝에 붙어 보였다 | **칸의 끝은 한 선에, 칸 밖의 글은 2px 안에서.** 모서리가 둥근 칸 옆에서는 같은 선의 글이 조금 나와 보인다 | `ui-review`가 잰다 | 초안 |
| 5 | 둥근 알약과 비치는 갈색을 어디에나 썼다 | **모양은 하는 일을 따른다.** 새 모양을 만들지 말고 `컴포넌트`에서 고른다. 꾸밈으로 카드, 배지, 반짝임 아이콘을 더하지 않는다 | `컴포넌트` 표에 없는 모양이 있는가 | 초안 |
| 6 | 식물과 창밖이 질감 없는 도형 조각처럼 보였다 | **가까이 보이는 물건에는 질감과 흠이 있다.** 나무는 결, 천은 올, 식물은 잎맥이 보인다 | 그 물건을 화면 가득 확대해 본다 | 초안 |
| 7 | 판이 고양이를 가렸다 | **판은 고양이를 가리지 않는다.** 아래에서 판이 올라오면 방을 그만큼 위로 올려, 고양이와 방석이 판 위에 보이게 한다. 자리가 모자라면 얼굴부터 지킨다 | 휴대폰 390×844에서 판을 모두 열어 본다 | 초안 |
| 8 | 아이콘마다 선 굵기가 다르고, 선끼리 뭉쳐 보였다 | **아이콘은 선 굵기를 하나로, 선 사이는 2px 이상.** 24px 칸에 2px 선으로 그린다 | 앱에서 쓰는 크기로 찍어 선이 붙는지 본다 | 초안 |

원칙끼리 부딪히면 **할 일을 할 수 있는가 → 고양이가 보이는가 → 예쁜가** 순서로 고른다.

## 4. 토큰

정확한 값은 이 파일 맨 위에 있고, 거기에 칸이 없는 것은 아래 `그 밖의 값`에 있다. **여기에 있는 값만 쓰고, 비슷한 색이나 크기를 새로 짐작하지 않는다.** 고칠 때는 `src/style.css` 맨 위 `:root`에서 고치고, `node studio/tokens.mjs`로 여기에 옮긴다. Figma 변수도 같은 이름이다(`--color-fill-main` ↔ `color/fill/main`).

- 색, 글자 크기, 둥글기, 간격, 그림자는 토큰만 쓴다. 맞는 것이 없으면 가까운 토큰을 먼저 써 보고, 그래도 안 되면 새 토큰을 제안한다.
- **방 위와 어두운 판**: 글은 `text-on-dark`, 판은 `glass-*`. **종이 판**: 글은 `text-on-light`, 바탕은 `paper-*`. 둘을 섞지 않는다.
- **강조색**: `accent-brick`은 재생과 켜짐, `accent-gold`는 어두운 곳의 아이콘, `accent-caramel`은 종이 위의 아이콘과 막대. 꾸밈으로 쓰지 않는다.
- **글자 크기는 한 화면에 셋까지**(시계 제외): 제목 `title`, 본문 `body`, 덧붙임 `label`. 가장 작은 글자는 `caption`(12px)이다.
- `font-clock`은 시계와 다이얼의 숫자에만 쓴다.

### 그 밖의 값

<!-- 값 시작: node studio/tokens.mjs 가 채운다. 손으로 고치지 않는다 -->

| 무엇 | 이름 | 값 |
|---|---|---|
| 높이와 크기 | `chip` | 36px |
| 높이와 크기 | `chip-small` | 32px |
| 높이와 크기 | `tool` | 44px |
| 높이와 크기 | `tool-small` | 38px |
| 높이와 크기 | `button` | 44px |
| 높이와 크기 | `button-short` | 40px |
| 높이와 크기 | `coat` | 76px |
| 높이와 크기 | `coat-short` | 46px |
| 높이와 크기 | `dock` | 54px |
| 높이와 크기 | `go` | 66px |
| 높이와 크기 | `go-small` | 60px |
| 높이와 크기 | `spot` | 30px |
| 높이와 크기 | `icon` | 22px |
| 높이와 크기 | `icon-chip` | 20px |
| 높이와 크기 | `icon-small` | 18px |
| 높이와 크기 | `icon-tiny` | 15px |
| 굵기 | `regular` | 400 |
| 굵기 | `medium` | 500 |
| 굵기 | `bold` | 700 |
| 그림자 | `shadow-line` | inset 0 0 0 1px line-glass |
| 그림자 | `shadow-chip` | 0 3px 16px #25160612 |
| 그림자 | `shadow-float` | 0 6px 20px #35230c29 |
| 그림자 | `shadow-dialog` | 0 20px 60px #26150838 |
| 그림자 | `shadow-tag` | 0 2px 5px #1a0d0580 |
| 그림자 | `shadow-text-label` | 0 1px 8px #391d114d |
| 그림자 | `shadow-text-note` | 0 1px 9px #271006cf |
| 그림자 | `shadow-text-clock` | 0 3px 25px #391f0f50 |
| 흐림 | `blur-glass` | 18px |
| 시계 글자 | `clock` | clamp(70px,12.3vh,142px) |
| 시계 자간 | `tracking-clock` | -0.052em |

<!-- 값 끝 -->

## 5. 컴포넌트

원본은 Figma `컴포넌트` 페이지에 있다. 새로 그리기 전에 여기서 고른다.

| 언제 | 쓰는 것 | 앱에서 | 규칙 |
|---|---|---|---|
| 이 화면에서 할 일 | 가장 중요한 단추 | 방 `#go`, 종이 `.main` | 한 화면에 하나. 동사로 끝나거나 고른 값을 담는다(25분으로 정하기) |
| 덜 중요한 할 일 | 보통 단추 | 방 `.dock button`, 종이 `.plain` | 가장 중요한 단추 옆에 둘까지 |
| 늘 있는 도구 | 동그란 도구 | `.tools button` | 아이콘만 쓰므로 뜻이 널리 알려진 것만. `title`과 `aria-label`을 꼭 단다 |
| 고르거나 읽을 것 | 종이 판 | `#panel` | 제목, 내용, 가장 중요한 단추 차례. 닫기는 오른쪽 위 |
| 꼭 답해야 하는 것 | 알림 모달 | `#notice` | 제목 한 줄, 글 두 문장, 단추 하나 |
| 한 일의 결과 | 잠깐 뜨는 안내 | `toast()` | 한 문장. 누를 것을 넣지 않는다 |
| 켜고 끄기 | 스위치 | `.switch` | 바로 적용된다. 이름은 켰을 때 일어나는 일로 쓴다 |
| 시간 고르기 | 다이얼 | `.dial` | 자주 쓰는 값은 아래에 단추로 함께 둔다 |
| 셋 가운데 하나 고르기 | 나란한 칸 | `.quick` | 누르면 바로 보이거나 들린다. 가장 중요한 단추에 고른 이름을 담고, 정하지 않고 닫으면 쓰던 것으로 돌아간다 |
| 처음 쓰는 사람에게 알리기 | 이용 안내 | `#panel.guide` | 한 장에 한 문장, 세 장까지. 글이 말하는 모습을 방에서 실제로 보인다. 기록이 없는 사람이 처음 열 때 한 번만 저절로 나온다. 오른쪽 위 물음표 단추로 다시 볼 수 있다 |
| 아직 비어 있을 때 | 빈 화면 | `#options .none` | 비어 있는 까닭 한 줄, 채우는 법 한 줄, 가장 중요한 단추 하나. 빈 그래프를 그리지 않는다 |
| 물건 고르기 | 이름표와 가게 안내판 | `#tags`, `#card` | 물건은 목록이 아니라 서랍 속에 실제로 놓아 보인다 |

모든 컴포넌트는 보통, 고름, 누를 수 없음, 키보드로 짚음의 모양이 서로 다르다. 누르는 자리는 44px, 좁은 곳에서도 40px보다 작지 않게 한다. 보이는 크기가 더 작으면 누르는 자리만 넓힌다.

### 아이콘

> 초안 (2027-01-01). 선 굵기와 선 사이는 원칙 8번을 따른다. 크기는 앱에서 잰 값이다.

| 무엇 | 규칙 | 확인하는 법 |
|---|---|---|
| 새로 그리는 때 | **있는 것부터 쓴다.** `main.ts`의 `paths`와 Figma `컴포넌트`에서 먼저 찾고, 같은 행동에는 같은 아이콘을 쓴다. 없을 때만 그린다 | 같은 뜻의 아이콘이 둘인지 본다 |
| 모양 | **선 끝과 모서리는 둥글게.** 24px 칸 가장자리에서 1px 안쪽에 그린다 | 24px 칸에 놓고 가장자리에 닿는지 본다 |
| 채우기 | **선으로만 그린다.** 재생과 멈춤은 채운다. 가장 중요한 단추 안에 있어 한눈에 보여야 한다. 꾸미기의 발가락도 채운다. 작아서 속을 비우면 선이 뭉친다 | 채운 곳이 이 셋뿐인지 본다 |
| 크기 | **아래 넷에서 고른다.** 새 크기를 만들지 않는다 | 토큰을 썼는지 본다 |

| 자리 | 크기 | 토큰 |
|---|---|---|
| 동그란 도구(넓은 화면), 판의 닫기와 앞뒤 넘기기 | 22px | `--size-icon` |
| 오늘, 코인, 꾸미기 알약, 판 안의 코인, 동그란 도구(휴대폰) | 20px | `--size-icon-chip` |
| 가장 중요한 단추, 자리 고르기 | 18px | `--size-icon-small` |
| 펼치기 | 15px | `--size-icon-tiny` |

### 규격

> 초안 (2026-12-31). 앱에서 잰 값을 그대로 적었다. 하나로 맞출 곳은 `아직 정하지 않은 것`의 `고를 것`에 있다.

단추나 판을 그릴 때 **아래 줄 하나를 골라 그대로 쓴다.** 비슷한 값을 새로 만들지 않는다. 맞는 줄이 없으면 먼저 새 줄을 제안하고, 디자이너가 좋다고 하면 적은 다음 만든다.

읽는 법: 값은 토큰 이름이다(`title` ↔ `--font-size-title`). `넓은 화면 / 휴대폰`(폭 700px까지)이고, 빗금이 없으면 같다. 좌우가 다르면 `왼쪽 오른쪽`으로 적는다. `-`는 정하지 않았다. `ui-review`가 이 표를 읽어 앱과 견주므로 **열 이름과 모양을 바꾸지 않는다.**

**방 위와 어두운 판의 단추**

| 이름 | 앱에서 | 높이 | 글자 | 굵기 | 좌우 여백 | 둥글기 | 바탕 | 글자색 |
|---|---|---|---|---|---|---|---|---|
| 가장 중요한 단추, 방 아래 | `#go` | go / go-small | title / lead | bold | 30px / 6 | pill | fill-main | text-on-light |
| 가장 중요한 단추, 가게 판 | `#take` | button | body / label | bold | 8 / 5 | pill | fill-main | text-on-light |
| 가장 중요한 단추, 자리 고르기 | `#placed` | button | body | bold | 8 | pill | fill-main | text-on-light |
| 가장 중요한 단추, 꾸미기 | `#dressed` | button | body | bold | 0 | pill | fill-main | text-on-light |
| 보통, 방 아래 | `#short` | dock / go-small | lead | medium | 8 / 7 8 | pill | glass-dock | text-on-dark |
| 보통, 가게 판 | `#card .row button` | button | body / label | medium | 8 / 5 | pill | fill-cell | text-on-dark |
| 보통, 자리 고르기 | `#keep` | button | body | medium | 8 | pill | glass-dock | text-on-dark |
| 작은 단추 | `#hush` | chip | label | medium | 6 | pill | fill-cell | text-on-dark |
| 왼쪽 위 알약 | `#today, #shop` | chip / chip-small | label / small | medium | 3 6 / 2 4 | pill | glass-chip | text-on-dark |
| 꾸미기 알약 | `#dress` | chip / chip-small | label | medium | - / 0 | pill | glass-chip | text-on-dark |
| 시계 위 알약 | `#choose` | 28px | label | medium | 6 | pill | glass-timer | text-on-dark |
| 배경음 이름 | `#which` | chip | label | medium | 5 3 | pill | fill-cell | text-on-dark |
| 동그란 도구 | `.tools button` | tool / tool-small | - | - | 0 | pill | glass-chip | text-on-dark |
| 고르는 칸, 무늬 | `.coats button` | coat | label | medium | 0 | lg | fill-cell | text-on-dark |
| 고르는 칸, 몸집 | `.rack button` | button | label | medium | 0 | lg | fill-cell | text-on-dark |
| 고양이 말풍선 | `#bubble span` | - | label | bold | 6 | lg | fill-main | text-on-light |
| 서랍 이름표 | `#tags button` | 30px | label | - | 5 | xs | - | - |
| 책상 위 자리 | `#spots button` | spot | - | - | 0 | 50% | - | - |

**종이 판의 단추**

| 이름 | 앱에서 | 높이 | 글자 | 굵기 | 좌우 여백 | 둥글기 | 바탕 | 글자색 |
|---|---|---|---|---|---|---|---|---|
| 가장 중요한 단추 | `#options .main` | 49px | lead | bold | 6 | md | fill-dark | text-on-dark |
| 가장 중요한 단추, 알림 모달 | `#noticed` | button | lead | bold | 0 | md | fill-dark | text-on-dark |
| 스위치 | `.switch` | - | lead | bold | 6 | md | - | text-on-light |
| 고르는 단추 | `.quick button` | button | lead | bold | 0 | md | - | text-on-light |
| 앞뒤로 넘기기 | `.weeks > button` | button | - | - | 0 | 50% | - | text-on-light |
| 기록의 하루 막대 | `.chart .day` | - | - | - | 0 | sm | - | text-on-light |
| 닫기 | `#close` | chip | - | - | 0 | 50% | paper-sand | text-on-light |
| 덜 중요한 할 일 | `#options .plain` | 49px | lead | medium | 6 | md | - | text-on-light |
| 건너뛰기 | `#options .skip` | button | body | regular | 4 | md | - | text-on-light-soft |
| 계정에 보관하기 | `#options .me` | - | lead | bold | 6 | md | - | text-on-light |
| 둘 중 고르기 | `#options > button` | 49px | lead | bold | 6 | md | - | text-on-light |

**판**

| 이름 | 앱에서 | 너비 | 좌우 여백 | 둥글기 | 바탕 | 글자색 |
|---|---|---|---|---|---|---|
| 종이 판 | `#panel` | 385px / - | 9 | panel | paper-base | text-on-light |
| 알림 모달 | `#notice` | 320px | 9 | panel | paper-base | text-on-light |
| 가게 안내판 | `#card` | 460px / 94vw | 7 / 5 | panel | glass-panel | text-on-dark |
| 소리 막대 | `#volume` | - | 3 | pill | glass-panel | text-on-dark |

판을 어디에 띄우는지는 `레이아웃`에 있다. 꾸미기 알약은 글이 보이면 왼쪽 위 알약과 여백이 같고, 폭 880px까지는 아이콘만 남아 여백도 달라진다.

**판 안의 글**

| 이름 | 앱에서 | 글자 | 굵기 | 줄 높이 | 글자색 |
|---|---|---|---|---|---|
| 창 제목 | `#panel h2` | heading | bold | - | text-on-light |
| 종이 판 작은 제목 | `#options h3` | body | bold | - | text-on-light |
| 이용 안내의 문장 | `#options .line` | heading | bold | 1.4 | text-on-light |
| 가장 큰 숫자 | `.weeks b` | number / - | bold | 1.2 | text-on-light |
| 빈 화면의 까닭 | `#options .none b` | lead | bold | - | text-on-light |
| 빈 화면의 설명 | `#options .none p` | body | regular | 1.6 | text-on-light-soft |
| 창 설명 | `#options > p` | label | regular | 1.6 | text-on-light-soft |
| 알림 모달 제목 | `#notice h2` | title | bold | - | text-on-light |
| 알림 모달 글 | `#notice p` | body | regular | 1.6 | text-on-light-soft |
| 가게 안내판 제목 | `#name` | title | bold | - | text-on-dark |
| 가게 안내판 글 | `#about` | label | regular | 1.5 | text-on-dark-soft |
| 자리 고르기 제목 | `#where` | title | bold | 1.5 | text-on-dark |

**상태**: 보통 모양에서 아래만 바꾼다. 높이, 글자 크기, 여백은 그대로 둔다.

| 상태 | 방 위와 어두운 판 | 종이 판 |
|---|---|---|
| 올림 | 1px 떠오른다. 알약과 도구는 `glass-chip-hover`, 방의 가장 중요한 단추는 `fill-white` | 1px 떠오른다. 바탕 `paper-sand`, 선 `line-selected`. 가장 중요한 단추는 `fill-dark-hover` |
| 누름 | 97%로 작아진다 | 97%로 작아진다 |
| 고름 | 바탕 `fill-main`, 글 `text-on-light`. 고르는 칸은 글도 `bold`. 이름표와 자리는 `accent-gold` | 바탕 `paper-sand`, 선 `line-selected` |
| 누를 수 없음 | 바탕 `fill-cell`, 글 `text-on-dark-soft`, `medium` | 바탕 `paper-sand`, 글 `text-on-light-soft`, 선 `line-paper` |
| 키보드로 짚음 | `line-focus` 3px 테두리를 4px 띄운다 | 같다 |

높이가 700px보다 낮은 화면은 자리가 모자라 더 줄인 값을 쓴다. 그 값은 `style.css`에만 있고 검사하지 않는다.

## 6. 글

- 짧은 해요체로 쓰고, 무엇을 하면 되는지로 끝낸다. "오류가 발생했습니다"가 아니라 "저장하지 못했어요. 이 창을 닫지 말아 주세요".
- 하나는 한 이름으로 부른다: **집중 · 쉬는 시간 · 코인 · 서랍 · 자리 · 데려오기(산다) · 구매 완료(산 것) · 배치된 물건(책상에 둔 것) · 서랍에 넣기(치운다)**.
- 고양이를 핑계로 재촉하지 않는다. "고양이가 슬퍼해요", "연속 기록이 끊겨요"는 쓰지 않는다.
- 느낌표, 그림 글자, "특별한", "완벽한"은 쓰지 않는다.

## 7. 레이아웃

> 초안 (2027-01-01). 자리와 숫자는 지금 앱에서 옮겨 적었다. 화면마다의 정확한 배치는 Figma에 있다.

휴대폰 390×844를 먼저 만들고 1440×900으로 넓힌다. 눕힌 낮은 화면(844×390)도 본다.

**자리**: 방이 화면을 가득 채우고, UI는 그 가장자리에 얹는다. 화면이 넓어져도 자리를 바꾸지 않는다.

| 자리 | 놓는 것 | 휴대폰 | 넓은 화면 |
|---|---|---|---|
| 위 왼쪽 | 오늘 기록, 코인, 꾸미기 | 양옆 5% | 양옆 3.2% |
| 위 오른쪽 | 늘 있는 도구 | 양옆 5% | 양옆 3.2% |
| 위 가운데 | 시계 | 위에서 13.5% | 위에서 6% |
| 가운데 | 고양이. UI를 놓지 않는다 | - | - |
| 아래 가운데 | 이 화면에서 할 일 | 아래에서 5% | 아래에서 4.2% |

**판**

- 세로 휴대폰에서는 아래에 붙이고 양쪽을 19px씩 남긴다. 뒤를 흐리지 않고, 시계와 단추는 숨긴다.
- 높이는 화면의 62%까지다. 낮은 화면에서는 가장 중요한 단추가 보이도록 460px까지 쓴다.
- 판이 올라온 만큼 방을 위로 올린다(원칙 7).
- 넓은 화면과 눕힌 화면에서는 가운데에 뜬다. 이때는 아직 고양이를 가린다.
- 안에서는 제목, 내용, 가장 중요한 단추 차례로 쌓고, 칸의 끝은 한 선에 맞춘다(원칙 4). 칸은 판 끝에서 24px, 칸 밖의 글은 26px에서 시작한다.

**간격**: 판과 단추 안에서는 `space-1`(4px)부터 `space-9`(24px)까지만 쓴다.

- 한 덩어리 안은 좁게(4~8px), 덩어리 사이는 그 두 배 넘게 띄운다. 선이나 칸을 더하기 전에 간격으로 먼저 나눈다.
- 종이 판의 안쪽 여백은 `space-9`(24px)다.
- 자리가 모자라면 글자를 줄이기 전에 내용을 뺀다.

움직임 줄이기를 켠 기기에서는 꾸미는 움직임을 멈춘다.

### 3D 방

휴대폰에서도 가볍게 돌아가도록, 매번 계산할 것과 미리 만들어 둘 것을 나눈다.

- **빛은 미리 굽는다.** 움직이지 않는 빛과 그늘은 Blender의 Cycles로 계산해 그림에 담는다(`studio/miniature/bake.py`). 앱은 햇빛과 반사처럼 움직임에 따라 변하는 빛만 계산한다.
- **질감은 그림으로 입힌다.** 나무, 천, 벽 그림을 반복해 깔고, 굴곡은 그 그림에서 계산한다.
- **그늘은 물건을 따라간다.** 옮길 수 있는 물건의 그늘은 방에 굽지 않고 따로 굽는다.

### 3D 고양이

| 겪은 문제 | 원칙 | 확인하는 법 | 상태 |
|---|---|---|---|
| 눈 둘레와 코가 얼룩졌다. 털 겹과 살갗이 같은 자리에 겹쳤다 | **면을 같은 자리에 겹치지 않는다.** 털이 없는 눈 둘레, 코, 입에는 털 겹을 그리지 않는다 | 고양이 곁으로 다가가 얼굴을 확대해 본다 | 초안 |
| 휴대폰에서 화면이 심하게 끊겼다. 그리는 시간의 절반 넘게 털이 썼다 | **끊기면 털부터 줄인다.** 선명함은 그다음에 줄이고, 1.5배 밑으로는 내리지 않는다 | 휴대폰에서 끊기는지, 흐려 보이는지 본다 | 초안 |
| 홍채가 옆으로 늘어나 있었다 | **얼굴은 고양이 사진과 견주며 고친다.** 앞과 옆 사진에 겹쳐 놓고 맞춘다 | 같은 각도의 사진을 나란히 놓고 본다 | 초안 |

## 8. 바꾸지 않기로 한 것

바꾸려면 먼저 묻는다.

- 코인은 집중으로만 얻는다. 돈으로 살 수 없다.
- 며칠을 이어 왔는지(연속 기록)는 세지도, 보이지도 않는다. 하루를 쉬면 잃는 숫자가 생겨 재촉이 된다.
- 기록과 코인은 이 기기 안에만 남는다.
- 물건은 정해진 자리에만 놓는다.
- 고양이의 얼굴과 털, 방의 빛과 색 구성은 말없이 바꾸지 않는다.
- 움직임 줄이기를 켜도 할 수 있는 일은 같다.

## 9. 아직 정하지 않은 것

### 빈칸

아직 규칙이 없다. 필요해지면 먼저 묻고, 정하면 맞는 자리에 적은 뒤 여기서 지운다.

- **움직임의 빠르기**: 올림과 누름의 모양은 있지만 얼마나 빠르게 움직이는지는 정하지 않았다.
- **띄우는 기준**: 그림자 값은 있지만 언제 쓰고 언제 쓰지 않는지는 정하지 않았다.
- **숫자와 날짜**: 시간, 날짜, 단위를 어떻게 쓰는지 정하지 않았다.
- **넓은 화면의 판**: 가운데에 떠서 고양이를 가린다. 어디로 옮길지 정하지 않았다.

### 고를 것

같은 일을 하는데 값이 다르다. 일부러 다르게 둘지 하나로 맞출지 디자이너가 고른다. 고르면 `규격` 표를 고치고 여기서 지운다.

| # | 무엇이 다른가 | 지금 | 제안 |
|---|---|---|---|
| 1 | 종이 판의 가장 중요한 단추 높이 | 집중 시간 49px, 알림 모달 44px | 44px(`button`) |
| 2 | 휴대폰에서 어두운 판의 단추 글자 | 가게 14px, 자리 고르기와 꾸미기 15px | 15px(`body`). 가게는 글이 길어 넘치는지 먼저 본다 |
| 3 | 휴대폰에서 어두운 판의 단추 좌우 여백 | 가게 12px, 자리 고르기 20px | 가게는 단추가 셋이라 그대로 둔다 |
| 4 | 제목 크기 | 종이 판 22px, 알림 모달 18px | 그대로 둔다. 모달은 작은 판이다 |
| 5 | 설명 글의 줄 높이 | 종이 1.6, 어두운 판 1.5 | 1.6 |
| 6 | 토큰이 없는 값 | 시계 위 알약 28px, 이름표 30px, 방의 가장 중요한 단추 여백 30px | 이름표는 `spot`(30px), 가장 중요한 단추 여백은 `9`(24px). 알약은 토큰을 새로 만든다 |

### 지금 앱에서 원칙과 어긋난 곳

이 문서를 쓰며 확인한 것이다. 고친 것은 지운다.

| 원칙 | 어디 | 무엇이 |
|---|---|---|
| 컴포넌트 | 종이 판의 닫기 | 휴대폰에서 누르는 자리가 36px이다 |
| 1 | 대기 화면 | 가장 중요한 단추 말고도 단추가 여덟이다(위 왼쪽 셋, 위 오른쪽 넷, 시계 위 하나) |

## 10. 고치는 법

같은 문제가 두 번째로 나오면 `원칙` 표에 한 줄을 보탠다. **문제, 원칙, 확인하는 법**을 모두 적을 수 있을 때만 넣고, 열 줄을 넘으면 비슷한 것을 합친다. 까닭이 있어 어긴 것은 어긴 까닭을 적는다. 원칙을 더하거나 바꾸면 `할 것과 하지 말 것`에도 한 줄로 옮긴다.

### Figma와 오가기

[Figma 파일](https://www.figma.com/design/N2m91RmKGvCzfbYQAnnq64)에서 쓰는 페이지는 넷이다.

- `UI 수정전 1230`: 고치기 전의 기준. **고치지 않는다.** 앱에서는 git 태그 `UI-수정전-1230`이 같은 상태다.
- `UI 수정후 1231`: 고쳐 나가는 판. 화면 14가지가 휴대폰(윗줄)과 넓은 화면(아랫줄)으로 있다.
- `컴포넌트`: 단추, 판, 가게, 아이콘의 원본.
- `UI 원칙`: 이 문서를 그림으로 풀어 둔 것. 이 문서를 고치면 함께 고친다.

**Figma에서 고칠 때**: 여러 곳에 쓰는 값은 변수에서, 단추 모양은 `컴포넌트`의 원본에서, 배치는 화면에서 고친다. 까닭이 있으면 그 자리에 댓글로 남긴다.

**앱에 옮길 때** ("Figma에서 고쳤어, 반영해 줘")

1. Figma 변수를 `:root`와 견주고, 달라진 것을 표로 보인 뒤 `src/style.css`를 고친다. `node studio/tokens.mjs`로 이 파일의 값도 맞춘다.
2. 배치와 아이콘이 달라진 곳을 찾아 `style.css`, `index.html`, `main.ts`의 `paths`를 고친다.
3. 댓글의 까닭은 `원칙` 표에, 바뀐 모양은 `규격`에 적는다.
4. 앱을 두 크기로 찍어 Figma와 견준다.

**Figma와 앱이 원래 다른 곳** (고치지 않는다): 시계 글꼴은 앱이 Georgia, Figma가 Gelasio다. 다이얼은 25분에 맞춘 그림이다. 창 설명은 Figma에서만 줄을 바꿔 두었다. 여는 화면, 쉬는 시간, 눕힌 휴대폰은 Figma에 없다.
