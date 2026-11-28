# elos-rebuild

대학 컴파일러 수업에서 팀으로 설계한 교육용 객체지향 언어 **ELOS**를, 그때 대신 고른 언어인 JavaScript로 컴파일되게 다시 만든다.

ELOS source → tokens → AST → IR → JavaScript, with every stage visible in the browser.

- 당시: 문법과 파싱 테이블을 손으로 만들었고, 완성까지 한 달이 걸렸다.
- 지금: 같은 문법표에서 출발해, 설계와 결정은 사람이 하고 구현은 코딩 에이전트가 한다.

목표는 완벽한 문법이 아니다. 수업에서 배운 컴파일러의 단계를 다시 떠올리며 빠르게 끝까지 만드는 것이다.

## 보는 법

- 플레이그라운드: <https://changbaebang.github.io/elos-rebuild/>
  - 토큰, AST, IR, JavaScript의 어느 조각이 원래 소스의 어느 글자에서 왔는지 마우스로 확인한다.
  - `실행` 뒤 한 걸음씩 넘기며 지금 줄, 호출별 변수, 객체, 출력을 본다.
- 설계: [docs/DESIGN.md](docs/DESIGN.md)
- 사람이 내린 결정과 따르지 않은 AI 제안: [docs/DECISIONS.md](docs/DECISIONS.md)
- 원래 문법표: [docs/original/grammar-table.csv](docs/original/grammar-table.csv)

## 실행

[Bun](https://bun.sh) 1.4 이상이 필요하다. 설치할 의존성은 없다.

```sh
bun test                 # 단계별 골든 테스트
bun run dev              # 플레이그라운드 (http://localhost:3000)
bun run build            # web/dist에 정적 파일 만들기

bun run elos run     tests/golden/sum/input.elos   # 실행
bun run elos compile tests/golden/sum/input.elos   # JavaScript 보기
bun run elos dump    tests/golden/sum/input.elos   # 토큰, AST, IR 보기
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

예제는 [tests/golden/](tests/golden/)에 있고, 플레이그라운드의 목록과 같다. 폴더마다 입력과 단계별 기대 출력이 있다.

## 언어 요약

| 문장 | 뜻 |
| ---- | -- |
| `X := 3 + 4` | 대입. 처음이면 선언 |
| `A := STACK()`, `A := STACK(X)` | 빈 객체, 값 하나를 담은 객체 |
| `A : FUNC_DEF` … `END` | 객체에 메서드 붙이기. `NAME`, `PARAMETER`, `RETURN` 순서 |
| `B := A -> F(X)`, `SELF -> F(X)` | 메서드 호출 |
| `X := TOP` | 메서드 안에서 자기 객체가 담은 값 |
| `PRINT X`, `RETURN X` | 출력, 반환 |
| `IF : 조건`, `ELSEIF : 조건`, `ELSE`, `END` | 조건문 |
| `WHILE : 조건` … `END`, `BREAK`, `CONTINUE` | 반복 |

비교는 `=`, `<>`, `<`, `<=`, `>`, `>=`이고, 조건 둘은 `(A = 1) AND (B = 2)`처럼 양쪽을 괄호로 묶어 `AND`, `OR`로 잇는다.

원래 문법 그대로라 생기는 제약이 있다. 객체에 값을 더 넣거나 빼는 구문이 없고, 매개변수가 없는 메서드는 정의할 수 없으며, 상속과 타입 검사는 없다.

## 구조

```
src/lexer.ts → src/parser.ts → src/lower.ts → src/codegen.ts + src/runtime.ts
```

[src/compile.ts](src/compile.ts)가 네 단계를 잇고, 화면([web/](web/))은 이 파일만 import한다.
