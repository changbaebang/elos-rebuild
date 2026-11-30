# elos-rebuild

**ELOS(Easy-Learning OOP with Stack Language)는 자료구조를 이해하려고 만드는 언어다.** 스택의 `PUSH`와 `POP`을 직접 다시 정의해 기능을 보태고, 값이 어떻게 들어가고 나가는지 한 걸음씩 눈으로 본다. 지금은 스택을 다룬다.

[![ELOS 플레이그라운드. 왼쪽에는 합을 아는 스택의 소스, 오른쪽에는 값이 쌓인 두 스택 A와 B가 보인다](docs/images/playground.png)](https://changbaebang.github.io/elos-rebuild/)

다시 정의한 `PUSH` 안이다. 스택 `B`에 `10`을 넣었고, 합(`TOTAL`)을 고치는 줄을 실행하기 직전이라 아직 `0`이다. 그림을 누르면 [플레이그라운드](https://changbaebang.github.io/elos-rebuild/)가 열린다.

2007년 대학 컴파일러 수업에서 다섯 명이 팀으로 설계한, 스택으로 객체지향을 쉽게 배우는 교육용 언어다. 나는 조장으로 언어 컨셉과 문법, 파싱 테이블을 맡았다. 이것을 그때 대신 고른 언어인 JavaScript로 컴파일되게 다시 만들었다.

ELOS source → tokens → AST → IR → JavaScript, with every stage visible in the browser.

- 당시: 문법과 파싱 테이블을 손으로 만들었고, 완성까지 한 달이 걸렸다.
- 지금: 같은 문법표에서 출발해, 설계와 결정은 사람이 하고 구현은 코딩 에이전트가 한다.

목표는 완벽한 문법이 아니다. 수업에서 배운 컴파일러의 단계를 다시 떠올리며 빠르게 끝까지 만드는 것이다.

## 보는 법

- 플레이그라운드: <https://changbaebang.github.io/elos-rebuild/>
  - `실행`이나 `자동 재생`으로 한 걸음씩 넘기며, 스택에 값이 들어오고 나가는 것과 지금 줄, 호출별 변수, 출력을 본다.
  - 토큰, AST, IR, JavaScript의 어느 조각이 원래 소스의 어느 글자에서 왔는지 마우스로 확인한다.
- 설계: [docs/DESIGN.md](docs/DESIGN.md)
- 사람이 내린 결정, 따르지 않은 AI 제안, 틀렸던 것과 막은 장치: [docs/DECISIONS.md](docs/DECISIONS.md)
- 원래 문법표: [docs/original/grammar-table.csv](docs/original/grammar-table.csv)

## 실행

[Bun](https://bun.sh) 1.4 이상이 필요하다. 설치할 의존성은 없다.

```sh
bun test                 # 단계별 골든 테스트
bun run dev              # 플레이그라운드 (http://localhost:3000)
bun run build            # web/dist에 정적 파일 만들기

bun run elos run     tests/golden/03-sum-stack/input.elos   # 실행
bun run elos compile tests/golden/03-sum-stack/input.elos   # JavaScript 보기
bun run elos dump    tests/golden/03-sum-stack/input.elos   # 토큰, AST, IR 보기
```

## 예제: 합을 늘 알고 있는 스택

`PUSH`와 `POP`을 다시 정의해, 값을 넣고 뺄 때마다 합을 고쳐 둔다.

```
SUM_STACK : TEMPLATE : STACK
SUM_STACK.TOTAL := 0

SUM_STACK : FUNC_DEF
   NAME : PUSH
   PARAMETER : NUMBER : X
   RETURN : NUMBER
   BASE -> PUSH(X)
   SELF.TOTAL := SELF.TOTAL + X
END

SUM_STACK : FUNC_DEF
   NAME : POP
   RETURN : NUMBER
   X := BASE -> POP()
   SELF.TOTAL := SELF.TOTAL - X
   RETURN X
END

SUM_STACK : FUNC_DEF
   NAME : GET_SUM
   RETURN : NUMBER
   T := SELF.TOTAL
   RETURN T
END

A := SUM_STACK()
B := SUM_STACK()

A -> PUSH(1)
A -> PUSH(2)
A -> PUSH(3)
B -> PUSH(10)

R := A -> GET_SUM()
PRINT R
R := B -> GET_SUM()
PRINT R

X := A -> POP()
PRINT X
R := A -> GET_SUM()
PRINT R
```

출력은 차례로 `6`, `10`, `3`, `3`이다. 두 스택 `A`와 `B`의 `TOTAL`은 따로다.

## 배우는 순서

| 예제 | 배우는 것 |
| ---- | --------- |
| [기본 1. 값과 계산](tests/golden/basic-1-values/input.elos) | 대입, 계산 순서, 문자열, 출력 |
| [기본 2. 조건과 반복](tests/golden/basic-2-loop/input.elos) | `WHILE`, `IF`, `ELSE` |
| [기본 3. 메서드](tests/golden/sum/input.elos) | 원래 발표 자료의 예제. 메서드 붙이고 부르기 |
| [1. 나중에 넣은 것이 먼저 나온다](tests/golden/01-lifo/input.elos) | 후입선출 |
| [2. 되돌리기와 다시 하기](tests/golden/02-undo/input.elos) | 스택이 쓰이는 곳 |
| [3. 합을 아는 스택](tests/golden/03-sum-stack/input.elos) | 동작 다시 정의하기, 인스턴스마다 따로인 값 |
| [4. 두 배로 넣는 스택](tests/golden/04-twice-stack/input.elos) | 넣기 전에 값 바꾸기 |
| [5. 후위 표기 계산기](tests/golden/05-postfix/input.elos) | 새 동작 보태기 |
| [6. 최댓값을 아는 스택](tests/golden/06-max-stack/input.elos) | 보조 스택이 필요한 까닭 |
| [7. 맨 위 값만 보기](tests/golden/07-peek/input.elos) | 꺼내지 않고 맨 위를 보는 것(`TOP`)과 꺼내는 것(`POP`)의 차이 |

[tests/golden/](tests/golden/)의 폴더마다 입력과 단계별 기대 출력이 있고, `title.txt`가 있는 폴더가 플레이그라운드의 예제 목록이다.

## 언어 요약

| 문장 | 뜻 |
| ---- | -- |
| `A := STACK()`, `A := STACK(X)` | 빈 스택, 값 하나를 담고 시작하는 스택 |
| `A -> PUSH(1)`, `X := A -> POP()` | 넣기, 꺼내기 |
| `S : TEMPLATE : STACK` | 스택의 설계도 |
| `S.TOTAL := 0` | 설계도의 처음 값. 숫자, 문자열, `STACK()` |
| `A := S()` | 설계도로 스택 만들기 |
| `S : FUNC_DEF` … `END` | 메서드 정의. `NAME`, `PARAMETER`(없으면 생략), `RETURN` 순서. `PUSH`, `POP`이면 다시 정의 |
| `BASE -> PUSH(X)`, `X := BASE -> POP()` | 메서드 안에서 원래 동작 부르기 |
| `SELF.TOTAL`, `SELF -> F(X)` | 메서드 안에서 자기 값과 자기 메서드 |
| `X := TOP` | 메서드 안에서 자기 맨 위 값 |
| `X := 3 + 4` | 대입. 처음이면 선언 |
| `PRINT X`, `RETURN X` | 출력, 반환 |
| `IF : 조건`, `ELSEIF : 조건`, `ELSE`, `END` | 조건문 |
| `WHILE : 조건` … `END`, `BREAK`, `CONTINUE` | 반복 |

비교는 `=`, `<>`, `<`, `<=`, `>`, `>=`이고, 조건 둘은 `(A = 1) AND (B = 2)`처럼 양쪽을 괄호로 묶어 `AND`, `OR`로 잇는다.

아직 없는 것: 스택 밖의 자료구조, 설계도끼리의 상속, 타입 검사. 인스턴스의 값은 메서드를 거쳐서만 다룬다.

## 구조

```
src/lexer.ts → src/parser.ts → src/lower.ts → src/codegen.ts + src/runtime.ts
```

[src/compile.ts](src/compile.ts)가 네 단계를 잇고, 화면([web/](web/))은 이 파일만 import한다.
