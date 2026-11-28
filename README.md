# elos-rebuild

대학 컴파일러 수업에서 팀으로 설계한 교육용 객체지향 언어 **ELOS**를, 그때 대신 고른 언어인 JavaScript로 컴파일되게 다시 만든다.

ELOS source → tokens → AST → IR → JavaScript, with every stage visible in the browser.

- 당시: 문법과 파싱 테이블을 손으로 만들었고, 완성까지 한 달이 걸렸다.
- 지금: 같은 문법표에서 출발해, 설계와 결정은 사람이 하고 구현은 코딩 에이전트가 한다.

## 보는 법

- 플레이그라운드: 준비 중 (GitHub Pages)
- 설계: [docs/DESIGN.md](docs/DESIGN.md)
- 사람이 내린 결정과 따르지 않은 AI 제안: [docs/DECISIONS.md](docs/DECISIONS.md)
- 사람이 읽고 자기 말로 적은 곳: [docs/READING.md](docs/READING.md)
- 원래 문법표: [docs/original/grammar-table.csv](docs/original/grammar-table.csv)

## 실행

[Bun](https://bun.sh) 1.4 이상이 필요하다. 설치할 의존성은 없다.

```sh
bun test                 # 단계별 골든 테스트
bun run dev              # 플레이그라운드 (http://localhost:3000)
bun run elos run tests/golden/sum/input.elos
```

## 예제

```
A := STACK()
A : FUNC_DEF
   NAME : SUM
   PARAMETER : NUMBER : N1 , NUMBER : N2
   RETURN : NUMBER

   SUM := N1 + N2
   RETURN SUM
END

N1 := 4
N2 := 6
B := A -> SUM( N1 , N2 )
PRINT B
```

출력: `10`
