-- 계정. 카카오에서는 회원번호만 받는다. name 은 다른 사람에게 보이는 별명으로, 서버가 지어 준다. tag 는 앱이 계정을 가리는 무작위 이름표다
CREATE TABLE account(
 id INTEGER PRIMARY KEY,
 kakao TEXT NOT NULL UNIQUE,
 tag TEXT NOT NULL,
 name TEXT NOT NULL,
 made INTEGER NOT NULL
);
-- 계정마다 한 줄. rev 는 고칠 때마다 1씩 는다. book 은 앱의 장부(sunspot/src/book.ts)를 적은 글이다
CREATE TABLE save(
 account INTEGER PRIMARY KEY REFERENCES account(id) ON DELETE CASCADE,
 rev INTEGER NOT NULL DEFAULT 0,
 book TEXT NOT NULL DEFAULT '',
 look TEXT NOT NULL DEFAULT '',
 at INTEGER NOT NULL
);
-- 로그인한 기기. 열쇠는 그대로 두지 않고 해시만 적는다
CREATE TABLE session(
 hash TEXT PRIMARY KEY,
 account INTEGER NOT NULL REFERENCES account(id) ON DELETE CASCADE,
 used INTEGER NOT NULL
);
CREATE INDEX session_account ON session(account);
CREATE INDEX session_used ON session(used);
-- 로그인하는 몇 분 동안만 쓰는 표. account 가 없으면 카카오에 다녀오는 중이고, 있으면 앱이 열쇠로 바꿔 갈 차례다
CREATE TABLE ticket(
 hash TEXT PRIMARY KEY,
 challenge TEXT NOT NULL,
 back TEXT NOT NULL,
 account INTEGER REFERENCES account(id) ON DELETE CASCADE,
 made INTEGER NOT NULL
);
CREATE INDEX ticket_made ON ticket(made);
