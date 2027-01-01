# 서버

카카오로 로그인해 코인과 물건, 집중 기록, 고양이 모습을 계정에 보관하고, 함께 집중하는 사람의 고양이를 서로의 방에 들인다. Cloudflare Workers 에서 돈다. 기록은 D1, 실시간 연결은 Durable Object(`Hall`)가 맡는다.

## 이 컴퓨터에서 돌리기

```sh
cd sunspot/server
npm ci
cp .dev.vars.example .dev.vars
npm run dev
```

앱을 `localhost` 나 `127.0.0.1` 로 열면 저절로 이 서버를 쓴다. 카카오 키가 비어 있으면 시험 사용자를 고르는 화면이 나온다. 시험은 `npm test`.

## 무엇을 보관하나

| 것 | 까닭 |
|---|---|
| 카카오 회원번호 | 같은 사람인지 알기 위해. 이름, 이메일, 전화번호, 카카오 토큰은 받거나 적지 않는다 |
| 별명 | 서버가 무작위로 짓는다. 계정 화면에만 보인다 |
| 장부와 고양이 모습 | 여러 기기에서 이어 쓰기 위해 |
| 로그인 열쇠의 해시와 마지막으로 쓴 때 | 180일 동안 쓰지 않으면 지운다 |

"계정 지우기"를 누르거나 카카오에서 연결을 끊으면(`POST /kakao`) 모두 지운다. 부른 사람의 접속 주소가 남지 않게 호출 기록과 추적은 꺼 두었다. 보관하는 것이 바뀌면 [개인정보 처리방침](../../docs/privacy.html)도 고친다.

## 맞추는 방법

서버는 글에 번호(rev)만 매긴다. 앱은 창을 열 때 먼저 모두 받아 `Book` 으로 합친 뒤에 올리고, 그사이 다른 기기가 올렸으면(409) 다시 합쳐 올린다. 하는 중인 집중은 올리지 않는다. 코인은 앱이 셈하므로 마음먹으면 고칠 수 있다. 코인으로 순위를 매기거나 사고팔게 되면 서버에서 셈해야 한다.

함께 집중하기는 로그인하지 않아도 되고, 집중하는 동안에만 이어 둔다. 집중마다 새로 뽑는 번호와 고양이 모습만 받고 적어 두지 않으며, 다른 사람에게는 모습만 알린다. 한 곳에 30명까지 앉고, 차면 다음 곳(모두 20곳)에 앉는다.

## 처음 공개할 때

계정과 키는 직접 만든다.

1. `npx wrangler login` 으로 Cloudflare 에 들어간다. (했다)
2. `npx wrangler d1 create cat-room` 이 알려 준 `database_id` 를 `wrangler.jsonc` 에 넣고 `npx wrangler d1 migrations apply DB --remote`. (했다)
3. 카카오디벨로퍼스에서 앱을 만들고 카카오 로그인을 켠 뒤, REST API 키의 리다이렉트 URI 에 `https://cat-room.sunspot-server.workers.dev/login/kakao` 를 적는다. 동의 항목은 고르지 않아도 된다. **앱 > 웹훅 > 계정 상태 변경 웹훅**에는 `https://cat-room.sunspot-server.workers.dev/kakao` 를 적고 OAuth 의 User Unlinked 만 고른다. 비슷한 "연결 해제 웹훅"은 Cloudflare 가 `workers.dev` 로 오는 요청을 막아(1010) 쓸 수 없다.
4. `npx wrangler secret put KAKAO_KEY`, `KAKAO_SECRET`, `KAKAO_ADMIN`. 마지막 것은 계정을 지울 때 카카오 연결까지 끊는 데 쓴다.
5. `npx wrangler deploy`. 비밀 값만 바꿨으면 다시 올리지 않아도 된다.
6. `src/cloud.ts` 의 `SERVER` 에 서버 주소를 넣고 앱을 다시 빌드한다. 비어 있는 동안에는 로그인이 화면에 나오지 않는다.

공개하기 전에 개인정보 처리방침의 시행일과 연락처를 채우고, 카카오 단추의 말풍선을 카카오가 나눠 주는 그림과 견준다.
