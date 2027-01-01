# 소리 원칙

> 초안 (2026-12-30). 원칙은 디자이너가 고르고 고친다. 정한 것은 `정함`, 아직이면 `초안`으로 둔다.

효과음과 배경 소리를 새로 만들거나 고칠 때 먼저 읽는다. 화면은 [DESIGN.md](DESIGN.md), 만드는 차례는 `hodu-make` 스킬에 있다.

**한 줄 방향**: 창가 책상에서 실제로 날 법한 소리만, 집중을 깨지 않을 만큼 작게 낸다.

**AI는 소리를 듣지 못한다.** 길이와 크기는 잴 수 있지만 좋은 소리인지는 모른다. 그래서 늘 후보를 만들어 사람이 듣고 고른다. AI가 "자연스럽다"고 말하는 것은 근거가 되지 않는다.

## 1. 원칙

| # | 되풀이된 문제 | 원칙 | 확인하는 법 | 상태 |
|---|---|---|---|---|
| 1 | 전자음처럼 들려 방과 어울리지 않는다 | **소리마다 나는 물건이 있다.** 나무, 천, 종이, 도자기, 고양이, 창밖 가운데 무엇이 내는지 먼저 정한다 | 무엇이 무엇에 닿는 소리인지 한 문장으로 쓸 수 있는가 | 초안 |
| 2 | 집중 끝 알림이 같은 세 음을 두 번 되풀이한다 | **한 번만 알린다.** 같은 가락을 되풀이하지 않는다. 못 들은 사람에게는 화면과 창 밖 알림이 알린다 | 가락이 몇 번 나는지 센다 | 초안 |
| 3 | 소리를 넣을 곳이 자꾸 늘어난다 | **단추에는 소리를 붙이지 않는다.** 방 안의 물건이 움직이거나, 고양이가 무엇을 하거나, 시간이 끝났을 때만 낸다 | 2번 표에 있는 쓰임인가 | 초안 |
| 4 | 같은 소리가 똑같이 되풀이되면 기계처럼 들린다 | **자주 나는 소리는 날 때마다 조금 다르다.** 여러 벌을 두거나 높이와 크기를 조금씩 바꾼다 | 열 번 이어서 듣는다 | 초안 |
| 5 | 갑자기 커지면 놀란다 | **조용히 시작해 저절로 사그라진다.** 3번 표의 크기와 길이를 넘지 않는다 | `listen.mjs`가 잰다 | 초안 |
| 6 | 소리로만 알리면 꺼 둔 사람이 모른다 | **소리 없이도 쓸 수 있다.** 소리로 알리는 것은 화면에도 같이 보인다 | 소리를 끄고 써 본다 | 초안 |
| 7 | 코드로 만들면 전자음처럼 들리고, 살아 있는 목소리를 내기 어렵다 | **모든 소리는 일레븐랩스로 만든다.** 고양이 목소리, 발과 천, 서랍, 종, 바람, 새가 모두 들어간다. 코드로는 새로 만들지 않고, 크기와 자리와 울림만 다룬다 | `cat.json`에 그 이름의 파일이 있는가 | 정함 |
| 8 | 따로 만든 소리는 녹음한 곳이 제각각으로 들린다 | **모두 같은 자리에서 녹음한 것처럼 만든다.** 가까이에서, 실제로 녹음한 듯 자연스럽게, 울림 없는 조용한 방, 음악 없음, 주변 소리 없음. 바람만 예외다(4번) | 프롬프트에 다섯 조건이 다 있는가(4번). 다른 소리와 겹쳐 듣는다 | 정함 |

## 2. 소리가 나는 때

여기에 없는 때에 소리를 넣으려면 먼저 이 표에 한 줄을 보탠다.

| 때 | 소리 | 어디서 |
|---|---|---|
| 집중이 끝남 | 칼림바 세 음 한 번, 이어서 야옹 한 번 | `src/bell.ts` |
| 쉬는 시간이 끝남 | 마림바 두 음 한 번 | `src/bell.ts` |
| 놀러 온 고양이가 들어옴 | 문에 단 작은 종이 딸랑딸랑 한 번 (`bell`) | `src/voice.ts` |
| 서랍을 열고 닫음 | 나무가 미끄러지고 톡 닿는 소리 | `src/voice.ts` |
| 고양이가 걷고, 앉고, 눕고, 핥고, 하품함 | 발, 천, 털, 혀 | `src/voice.ts` |
| 쓰다듬음 | 골골송. 천천히 커지고 천천히 잦아든다 | `src/voice.ts` |
| 소리를 켜 둠 | 고른 배경음 하나: 창밖의 바람과 겨울새, 빗소리, 난로 소리 | `src/birds.ts` |

소리는 모두 일레븐랩스로 만들어 `studio/miniature/cat.json`에 담고 `src/clips.ts`가 푼다. 2026-12-31에 21가지를 모두 담았고, 2027-01-01에 종소리를 보탰다. 앱을 연 직후 파일이 다 풀리기 전에는 소리가 나지 않는다. 일레븐랩스 소리는 이 앱에서만 쓰고 따로 나누지 않는다.

## 3. 크기와 길이

크기는 소리 크기를 60에 두었을 때의 가장 큰 곳이다(1이 낼 수 있는 가장 큰 소리). `지금`은 2026-12-30에 잰 값이고, `넘지 않기`는 초안이다.

| 쓰임 | 지금 길이 | 지금 크기 | 길이 넘지 않기 | 크기 넘지 않기 |
|---|---|---|---|---|
| 발소리처럼 저절로 나는 것 | 0.07~0.11초 | 0.02~0.03 | 0.2초 | 0.05 |
| 몸이나 물건이 움직임 | 0.16~0.89초 | 0.08~0.22 | 1초 | 0.25 |
| 끝났다고 알림 | 집중 1.4초, 쉬는 시간 0.8초 | 0.2쯤 | 2초 | 0.25 |

## 4. 만들 때

- 후보는 셋. 음 하나만 다른 셋이 아니라 **물건이나 가락이 서로 다른 셋**으로 만든다.
- 평소 쓰는 기기에서, 다른 일을 하면서 듣는다. 이어폰과 휴대폰 스피커로 한 번씩 듣는다.
- 고르지 않은 것도 까닭을 5번에 한 줄 남긴다. 다음에 같은 것을 다시 만들지 않게 된다.
- 일레븐랩스로 만든 것(원칙 7) 말고는 바깥에서 가져온 소리를 쓰지 않는다. 꼭 필요하면 쓸 수 있는 조건부터 확인한다.

### 일레븐랩스에 맡길 때

프롬프트는 영어로, 이 차례로 쓴다.

1. **무엇이, 어떤 기분이나 움직임으로**: 다정한 고양이, 나무 서랍이 천천히
2. **소리의 생김새**: 짧게 한 번, 부드럽게 굴리듯, 1초에 두 번쯤
3. **늘 붙이는 조건**(원칙 8): 아래를 그대로 붙인다. 핥기와 골골송처럼 작은 소리는 `very close-up`으로 쓴다

```
close-up, natural real recording, dry quiet room, no music, no background noise
```

- 한 번에 나오는 후보를 사람이 듣고 고른다. 쓴 프롬프트는 5번에 함께 남긴다.
- 만들 때마다 크레딧이 든다. AI는 프롬프트까지 쓰고, 만들기 전에 묻는다.
- 고른 소리는 `studio/miniature/cat.json`에 아래 `이름`으로 담는다. 담으면 앱이 저절로 그 소리를 낸다. 담지 않은 이름은 소리가 나지 않는다.

### 쓴 프롬프트

2026-12-26에 v3 모델로 만들었다. 모두 뒤에 늘 붙이는 조건이 붙는다.

| 이름 | 소리 | 길이 | 앞부분 |
|---|---|---|---|
| `meow` | 야옹 | 1.5초 | A single short soft meow from a friendly adult house cat |
| `trill` | 짧은 울음 | 2초 | A single short happy cat trill, a soft rolled chirrup greeting |
| `yawn` | 하품 | 3초 | A single quiet sleepy house cat yawn, soft breathy open-mouth exhale with a tiny squeak |
| `lick` | 핥기 | 10초 | House cat licking and grooming its paw, soft small wet tongue licks, steady rhythm, about two licks per second (`very close-up`) |
| `purr` | 골골송 | 15초, 반복 | Contented house cat purring steadily, deep warm rumbling purr with clear inhale and exhale cycles (`very close-up`, `no meowing`) |

2026-12-30에 v3 모델로 만들었다. 프롬프트 영향은 30%로 두고, 자동 개선은 껐다. 바람을 빼고는 모두 뒤에 늘 붙이는 조건을 붙인다. `벌`은 앱에 담을 수로, 자주 나는 소리는 여러 벌을 담는다(원칙 4).

| 이름 | 소리 | 길이 | 벌 | 앞부분 |
|---|---|---|---|---|
| `wood` | 나무 딛기 | 0.5초 | 4 | 가: One single soft thud of a small cat's padded paw landing on a solid wooden table, low and round, exactly one hit, no claws, no second step, silence after<br>나: One soft fingertip pad gently tapping once on a thick wooden desk, dull low muted knock, exactly one tap, silence after |
| `cloth` | 천 딛기 | 0.5초 | 4 | A single tiny cat paw step on a thick linen cushion, soft muffled pat, very light |
| `settle` | 앉기 | 1초 | 2 | A small cat sitting down on a linen cushion, one short soft fabric rustle |
| `flop` | 드러눕기 | 1초 | 2 | A house cat flopping onto its side on a linen cushion, soft body thud with a brief fabric rustle |
| `grab` | 앞발로 잡기 | 0.5초 | 2 | A cat gently grabbing a hand with both soft front paws, one short muffled pat, playful, no claws |
| `kick` | 뒷발로 차기 | 0.5초 | 4 | A single soft bunny kick from a cat's furry hind paw against a hand, short muffled thump |
| `smack` | 입맛 다시기 | 0.5초 | 2 | A house cat smacking its lips once after a yawn, tiny soft wet mouth sound |
| `wipe` | 세수하기 | 0.6초 | 2 | A cat wiping its face once with a furry paw, one soft short brush of fur |
| `slide` | 서랍 열기 | 1초 | 1 | A small old wooden desk drawer sliding open slowly, soft wood on wood, gentle stop at the end |
| `shut` | 서랍 닫기 | 1초 | 1 | A small old wooden desk drawer sliding closed, soft wood on wood, ending with a light wooden tap |
| `focus` | 집중 끝 알림 | 2초 | 1 | 가: Wooden kalimba playing three slow separate notes going up, low then middle then high, played once, soft warm round plucks, gentle natural fade<br>나: Wooden marimba struck softly with a felt mallet, three slow separate notes going up, low then middle then high, played once, warm mellow wood tone, natural fade |
| `break` | 쉬는 시간 끝 알림 | 2초 | 1 | `focus`의 가, 나에서 세 음을 두 음(two slow separate notes going up, low then high)으로 바꿨다 |
| `박새` | 박새 | 3초 | 2 | A single great tit singing a short two-note winter song, clear and gentle, repeated three times |
| `참새` | 참새 | 2초 | 2 | A single sparrow chirping three or four short irregular chirps, light and gentle |
| `오목눈이` | 오목눈이 | 1초 | 2 | A single long-tailed tit giving one very soft high thin trill |
| `wind` | 창밖 바람 | 15초, 반복 | 1 | Very soft steady winter wind heard through a closed window, low and airy, no whistling, no gusts, no birds, no voices, no music, natural real recording |

2027-01-01에 같은 설정(v3, 프롬프트 영향 30%, 자동 개선 끔)으로 만들었다.

| 이름 | 소리 | 길이 | 벌 | 앞부분 |
|---|---|---|---|---|
| `bell` | 고양이가 들어올 때의 문 종 | 2초 | 4 | 가(놋쇠 종): A small brass shop door bell jingling once as a door gently opens, two or three light bright dings, soft and warm, natural fade<br>나(작은 방울 여러 개): A cluster of small round jingle bells hanging on a wooden door handle, shaken once as the door opens, one short light jingle, soft and delicate, natural fade<br>다(유리 풍경): A small thin glass wind chime hanging by a door, touched lightly once, two or three clear delicate tinkles, airy and soft, natural fade<br>라(카페 문 종): A cozy cafe door opening gently, the little bell hanging on it swings and rings twice, ding-a-ling, ding-a-ling, cheerful but quiet, natural fade<br>마(낮고 둥근 놋쇠 종): A single old brass hand bell on a wooden door, low mellow round tone, rung softly two times, warm and gentle, not sharp, not shrill, natural fade<br>바(고양이 목 방울): A tiny round bell on a cat's collar jingling as the cat trots in, three or four small light jingles, cute and soft, no meowing, natural fade |

2027-01-01에 배경음 둘을 같은 설정으로 만들었다. 한 번에 200크레딧이 들었다. 후보가 넷씩 나왔고, 하나씩 골랐다. 귀에 들리는 크기를 `wind`에 맞춰 담는다. 배경음을 바꿔도 크기가 달라지지 않게 하려는 것이다.

| 이름 | 소리 | 길이 | 벌 | 앞부분 |
|---|---|---|---|---|
| `rain` | 빗소리 | 15초, 반복 | 1 | Soft steady light rain heard from inside a quiet room through a closed window, small drops pattering on a wooden window sill, even and calm, no thunder, no wind gusts, no dripping tap, no birds, no voices, no music, natural real recording |
| `fire` | 난로 소리 | 15초, 반복 | 1 | Small wood stove fire burning quietly across a calm room, soft low flames with occasional gentle wood crackles, even and steady, no loud pops, no hissing, no wind, no footsteps, no voices, no music, natural real recording |

- 새는 `close-up`으로 또렷하게 만든다. 멀리서 들리는 느낌과 유리창 너머의 울림은 앱이 입힌다.
- 바람, 빗소리, 난로 소리는 그 자체가 주변 소리여서 `close-up`, `dry quiet room`, `no background noise`를 붙이지 않는다.
- `focus`는 세 음을 한 번만 낸다(원칙 2). `focus`와 `break`에는 `no music` 대신 `no background music`을 붙인다. 가락 자체를 빼지 않게 하려는 것이다.
- 일레븐랩스는 "세 음"이라고 적어도 한 음만 울리게 만들었다(후보 16개를 잰 결과). 그래서 녹음된 한 음의 높이만 바꿔 0.3초 간격으로 잇는다. `focus`는 도·미·솔처럼 세 음, `break`는 도·솔처럼 두 음이다.
- 담을 때는 앞뒤 빈 곳을 자르고, 전에 코드로 내던 소리보다 크게 들리지 않게 낮춘다. 드러눕기와 앞발로 잡기는 닿는 순간이 움직임보다 늦지 않게 앞을 더 자르고, 서랍 닫기는 톡 소리가 0.7초에 나게 앞을 비운다.

## 5. 고른 기록

| 날 | 쓰임 | 고른 것 | 버린 것과 까닭 |
|---|---|---|---|
| 2026-12-30 | 방석 딛기 `cloth` | 1·2·3·4번 |  |
| 2026-12-30 | 앉기 `settle` | 2·3번 | 1·4번 |
| 2026-12-30 | 드러눕기 `flop` | 1·3번 | 2·4번 |
| 2026-12-30 | 앞발로 잡기 `grab` | 2·3번 | 1·4번 |
| 2026-12-30 | 뒷발로 차기 `kick` | 1·2·3·4번 |  |
| 2026-12-30 | 입맛 다시기 `smack` | 2·4번 | 1·3번 |
| 2026-12-30 | 세수하기 `wipe` | 1·4번 | 2·3번 |
| 2026-12-30 | 서랍 열기 `slide` | 1번 | 2·3·4번 |
| 2026-12-30 | 서랍 닫기 `shut` | 1번 | 2·3·4번 |
| 2026-12-30 | 박새 | 1·4번 | 2·3번 |
| 2026-12-30 | 참새 | 1·3번 | 2·4번 |
| 2026-12-30 | 오목눈이 | 1·3번 | 2·4번 |
| 2026-12-30 | 창밖 바람 `wind` | 4번 | 1·2·3번 |
| 2026-12-30 | 나무 딛기 `wood` | 다시 고르기 | 네 개 모두. 셋은 두 번 닿는 것처럼 재어졌다 |
| 2026-12-30 | 집중 끝, 쉬는 시간 끝 알림 `focus` `break` | 다시 고르기 | 여덟 개 모두. 나무 막대 종으로 만들었다 |
| 2026-12-31 | 나무 딛기 `wood` | 가 1·3·4번, 나 3번 | 가 2번, 나 1·2·4번 |
| 2026-12-31 | 집중 끝 알림 `focus` | 가(칼림바) 1번, 세 음으로 이음 | 가 2·3·4번, 나 모두 |
| 2026-12-31 | 쉬는 시간 끝 알림 `break` | 나(마림바) 4번, 두 음으로 이음 | 가 모두, 나 1·2·3번 |
| 2027-01-01 | 고양이가 들어올 때의 문 종 `bell` | 처음에는 가(놋쇠 종) 1·2·3·4번 | 나·다 모두. 가도 써 본 뒤 다시 고르기로 했다 |
| 2027-01-01 | 고양이가 들어올 때의 문 종 `bell` | 라(카페 문 종) 1·2·3·4번. 번호는 따로 고르지 않아 네 개를 번갈아 낸다 | 가·마·바 모두 |
| 2027-01-01 | 빗소리 `rain` | 1번 | 2·3·4번 |
| 2027-01-01 | 난로 소리 `fire` | 1번 | 2·3·4번 |

고르지 않은 까닭은 따로 적어 둔 것이 없다. 번호는 한 프롬프트에서 나온 네 후보의 차례다.

## 6. 지금 앱에서 원칙과 어긋난 곳

찾은 것은 모두 고쳤다(2026-12-31). 새로 찾으면 `원칙 · 어디 · 무엇이`로 적는다.
