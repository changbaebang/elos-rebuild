# ELOS 설계

지금 동작하는 언어와 컴파일러를 설명한다. 하나하나를 왜 그렇게 정했는지는 [DECISIONS.md](DECISIONS.md)에 있고, 둘이 다르면 결정 기록이 이긴다.

## 1. 무엇을 만드나

**ELOS는 자료구조를 이해하려는 학습자를 위한 언어다.** 기본 자료구조의 동작을 직접 다시 정의해 기능을 보태고, 값이 들어가고 나가는 것을 눈으로 본다. 지금은 스택을 다룬다.

출발점은 대학 컴파일러 수업에서 팀으로 설계한 "초심자를 위한 OOP 교육용 언어"다. 당시에는 문법과 파싱 테이블을 완성하고 JFlex/Java CUP을 공부했다. 그 문법표에서 시작해 ELOS 소스를 JavaScript로 바꾸는 컴파일러를 TypeScript로 만들었다.

```
소스(.elos) → 토큰 → AST → IR → JavaScript
```

AST에서 바로 JavaScript를 찍지 않고 IR을 한 번 거친다. 이름 해석(선언인지 다시 대입인지, `SELF`가 무엇인지)과 위치 검사를 IR로 내리는 단계(lowering)에서 끝내고, 코드 생성기는 IR을 글자로 옮긴다.

### 하는 것

- 렉서, 재귀 하강 파서, AST, IR, JavaScript 코드 생성기와 런타임
- 원래 문법표의 문장과, 스택을 배우기 위해 더한 문장(10절)
- 줄과 칸이 붙은 오류 메시지(무엇을 기대했고 무엇이 왔는지)
- 단계별 골든 테스트
- 단계별 결과와 실행 과정을 보여 주는 웹 페이지 한 장

### 하지 않는 것

- 스택 밖의 자료구조(큐, 연결 리스트, 트리 등)
- 설계도끼리의 상속
- 타입 검사. `PARAMETER : NUMBER : N1`의 타입 이름은 읽고 IR에 남기되 검사하지 않는다.
- 최적화
- 의존성. Bun과 TypeScript, 브라우저 기본 API만 쓴다.

## 2. 원래 자료

| 파일 | 내용 |
| ---- | ---- |
| [original/grammar-table.csv](original/grammar-table.csv) | 원래 문법표. 왼쪽 열이 규칙의 오른쪽(RHS), 그 행의 기호 열이 줄여지는 비단말(LHS), 오른쪽 열들이 단말과 비단말 기호 범례다. |
| (공개하지 않음) 발표 자료 | 팀원 이름이 있어 저장소에 넣지 않는다. 예제 코드와 기호 범례만 이 문서로 옮긴다. |

원래 예제 코드([tests/golden/sum](../tests/golden/sum/input.elos))는 지금도 그대로 동작하고 `10`을 출력한다.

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

## 3. 토큰

"원래 기호"는 문법표 범례의 단말 기호다. 비어 있으면 규칙 안의 글자이거나 새로 더한 것이다.

| 원래 기호 | 토큰 | 글자 |
| --------- | ---- | ---- |
| a | `ASSIGN` | `:=` |
| b | `COLON` | `:` |
| c | `NEWLINE` | 줄바꿈. 연속 줄바꿈은 하나로 합치고 위치는 첫 줄바꿈이다 |
| d | `IDENT` | `[A-Za-z_][A-Za-z0-9_]*`, 대소문자 구분 |
| e | `STRING` | `"..."`. 이스케이프는 `\"`, `\\`만. 줄을 넘을 수 없다 |
| f | `COMPARE` | `=`, `<>`, `<`, `<=`, `>`, `>=` |
| g | `LOGIC` | `AND`, `OR` |
| i | `ADD_OP` | `+`, `-` |
| j | `JUMP` | `BREAK`, `CONTINUE` |
| k | `MUL_OP` | `*`, `/` |
| l | `NUMBER_LIT` | `12`, `1.5` |
| n | `TYPE` | `NUMBER`, `STRING` (`STACK`은 예약어이면서 타입 자리에도 쓴다) |
| α, β, γ | `IF`, `ELSE_IF`, `ELSE` | `IF`, `ELSEIF`, `ELSE` |
| Ω | `END` | `END` |
| | 예약어마다 같은 이름 | `PRINT`, `RETURN`, `STACK`, `TOP`, `SELF`, `FUNC_DEF`, `NAME`, `PARAMETER`, `WHILE`, `TEMPLATE`, `BASE` |
| | `LPAREN`, `RPAREN`, `COMMA`, `ARROW`, `DOT` | `(`, `)`, `,`, `->`, `.` |
| | `EOF` | 파일의 끝 |

범례의 h(부호)는 쓰는 규칙이 없어 두지 않았다. 음수는 `0 - X`로 쓴다. 파일이 줄바꿈 없이 끝나면 렉서가 `NEWLINE`을 넣는다. CRLF를 받고, 파일을 읽을 때 앞의 BOM은 사라진다.

## 4. 문법

```ebnf
program       = { NEWLINE } , { statement } ;
statement     = simple_stmt , NEWLINE | compound_stmt ;

simple_stmt   = assign_stmt
              | method_call | self_call | base_call
              | "PRINT" , IDENT
              | "RETURN" , IDENT
              | JUMP
              | template_def | field_init | field_assign ;

assign_stmt   = IDENT , ":=" , ( expr | method_call | self_call | base_call
                               | new_instance | stack_new | STRING | "TOP" ) ;

stack_new     = "STACK" , "(" , [ IDENT ] , ")" ;
new_instance  = IDENT , "(" , ")" ;
method_call   = IDENT , "->" , call ;
self_call     = "SELF" , "->" , call ;
base_call     = "BASE" , "->" , call ;
call          = IDENT , "(" , [ arg , { "," , arg } ] , ")" ;
arg           = IDENT | NUMBER_LIT ;

template_def  = IDENT , ":" , "TEMPLATE" , ":" , "STACK" ;
field_init    = IDENT , "." , IDENT , ":=" , ( NUMBER_LIT | STRING | "STACK" , "(" , ")" ) ;
field_assign  = "SELF" , "." , IDENT , ":=" , expr ;

compound_stmt = if_stmt | while_stmt | func_def ;

if_stmt       = "IF" , ":" , cond , NEWLINE , block
                , { "ELSEIF" , ":" , cond , NEWLINE , block }
                , [ "ELSE" , NEWLINE , block ]
                , "END" , NEWLINE ;
while_stmt    = "WHILE" , ":" , cond , NEWLINE , block , "END" , NEWLINE ;

func_def      = IDENT , ":" , "FUNC_DEF" , NEWLINE
                , "NAME" , ":" , IDENT , NEWLINE
                , [ "PARAMETER" , ":" , param , { "," , param } , NEWLINE ]
                , "RETURN" , ":" , type , NEWLINE
                , block , "END" , NEWLINE ;
param         = type , ":" , IDENT ;
type          = TYPE | "STACK" ;

block         = statement , { statement } ;

cond          = expr , COMPARE , expr
              | "(" , cond , ")" , LOGIC , "(" , cond , ")" ;
expr          = term , { ADD_OP , term } ;
term          = factor , { MUL_OP , factor } ;
factor        = IDENT | NUMBER_LIT | "SELF" , "." , IDENT | "(" , expr , ")" ;
```

조건 하나는 괄호로 묶지 않는다. `(`가 식을 여는지 조건을 여는지는 한 토큰으로 알 수 없어, 파서는 짝이 되는 `)` 앞에 비교 연산자가 있는지 미리 본다.

## 5. 의미와 JavaScript 대응

| ELOS | 뜻 | JavaScript |
| ---- | -- | ---------- |
| `X := 3 + 4` | 대입. 처음이면 선언 | `var X = 3 + 4;` 그다음부터 `X = ...;` |
| `A := STACK()`, `A := STACK(X)` | 빈 스택, X를 담고 시작하는 스택 | `__elos.stack()`, `__elos.stack(X)` |
| `A -> PUSH(1)`, `X := A -> POP()` | 넣기, 꺼내기 | `__elos.at(줄, 칸, A, "PUSH").PUSH(1)` |
| `S : TEMPLATE : STACK` | 스택의 설계도 | `var S = __elos.template("S");` |
| `S.TOTAL := 0` | 설계도의 처음 값 | `S.$TOTAL = 0;` |
| `A := S()` | 설계도로 빈 스택을 만들고 처음 값을 복사 | `__elos.create(S)` |
| `S : FUNC_DEF` … `END` | 설계도나 스택에 메서드 붙이기 | `S.PUSH = function (X) { ... };` |
| `B := A -> SUM(N1, N2)` | 메서드 호출 | `__elos.at(줄, 칸, A, "SUM").SUM(N1, N2)` |
| `SELF -> F(Y)` | 자기 메서드 | `__elos.at(줄, 칸, this, "F").F(Y)` |
| `BASE -> PUSH(X)`, `BASE -> POP()` | 다시 정의하기 전의 동작 | `__elos.push(this, X, 줄, 칸)`, `__elos.pop(this, 줄, 칸)` |
| `SELF.TOTAL` | 자기 인스턴스의 값 | `this.$TOTAL` |
| `X := TOP` | 자기 맨 위 값 | `__elos.top(this, 줄, 칸)` |
| `PRINT X`, `RETURN X` | 출력, 반환 | `__elos.print(X);`, `return X;` |
| `IF`, `ELSEIF`, `ELSE`, `WHILE` | 조건과 반복 | `if`, `else if`, `else`, `while` |
| `=`, `<>`, `AND`, `OR` | 비교와 논리 | `===`, `!==`, `&&`, `\|\|` |

### 규칙

- 스코프는 프로그램과 메서드 두 가지다. `IF`, `WHILE` 블록은 스코프를 만들지 않는다. 메서드 안에서 바깥과 같은 이름에 대입하면 새 지역 변수가 된다.
- `SELF`, `BASE`, `TOP`, `RETURN`은 메서드 안에서, `BREAK`, `CONTINUE`는 반복 안에서만 쓴다.
- 변수 이름으로 JavaScript 예약어, `arguments`, `eval`, `__elos`는 쓸 수 없다.
- 읽는 이름은 그 스코프나 바깥 스코프 어딘가에서 대입해야 한다. 한 번도 대입하지 않은 이름은 컴파일 오류다.
- 설계도에는 값을 넣거나 메서드를 부를 수 없다. 설계도 선언, 처음 값, 설계도 메서드는 블록 밖에, 첫 인스턴스를 만드는 줄보다 앞에 쓴다.
- `SELF.이름`은 그 설계도에 처음 값이 있어야 한다. 메서드 밖에서는 인스턴스의 값을 읽거나 쓸 수 없다.
- 처음 값이 `STACK()`이면 인스턴스마다 새로 만든다.
- `PUSH`, `POP`이라는 메서드를 정의하면 기본 동작을 다시 정의한다. `BASE`는 이 두 가지만 부른다.
- 빈 스택의 `POP`, `TOP`, 값 없는 `PUSH`, 없는 메서드 호출, 스택이 아닌 값의 호출은 줄과 칸이 있는 실행 오류다.
- `PRINT`는 스택을 `STACK(1, 2, 3)`처럼, 설계도의 인스턴스를 `SUM_STACK(1, 2, 3)`처럼 보인다. 오른쪽이 맨 위다.

생성한 JavaScript는 `"use strict"`, 런타임 `__elos`, 사용자 코드를 감싼 함수 순서다. 외부 모듈을 불러오지 않는다.

## 6. IR

AST와 JavaScript 사이의 중간 표현이다. lowering에서 하는 일은 넷이다.

1. **스코프 해석**: 스코프마다 처음 대입은 `Declare`, 그다음은 `Assign`으로 나눈다. 매개변수는 선언된 것으로 본다.
2. **위치 검사**: 5절의 규칙 가운데 어디에 쓸 수 있는지를 확인한다.
3. **호출 정규화**: `A -> F(x)`, `SELF -> F(x)`, `BASE -> F(x)`를 대상만 다른 `CallMethod` 하나로 만든다.
4. **설계도 검사**: 설계도와 변수를 구분하고, 필드 이름과 정의 순서를 확인한다.

타입은 [src/ir.ts](../src/ir.ts)에 있고 모든 노드가 원래 소스의 위치(`span`)를 가진다. IR은 JSON으로 덤프하며 골든 테스트가 이 JSON을 비교한다.

## 7. 폴더

```
src/
  span.ts       Span(줄, 칸, 시작, 끝)과 트리 출력
  lexer.ts      소스 → Token[]
  parser.ts     Token[] → AST (재귀 하강)
  ast.ts        AST 타입
  lower.ts      AST → IR
  ir.ts         IR 타입
  codegen.ts    IR → JavaScript와 줄 대응표
  runtime.ts    __elos 런타임 소스
  compile.ts    네 단계를 잇는 진입점, 걸음 실행
  errors.ts     ElosError(stage, span, expected, found)
  cli.ts        bun run elos run|compile|dump <file>
web/            플레이그라운드 한 장(index.html, main.ts)
scripts/        build.ts(web/dist 만들기), dev.ts(개발 서버)
tests/
  golden/<이름>/  input.elos, stdout.txt, tokens.txt, ast.json, ir.json, out.js, title.txt(화면에 보일 때)
  golden.test.ts  폴더를 돌며 단계별 출력과 동작을 비교
  errors.test.ts  잘못된 입력과 기대 오류 메시지
.github/workflows/pages.yml  테스트하고 배포
docs/           DESIGN.md, DECISIONS.md, original/, images/(README의 화면 캡처)
```

의존 방향: `lexer → parser → lower → codegen`. 앞 단계는 뒤 단계를 import하지 않는다. `web/`은 `src/compile.ts`만 import한다.

## 8. 테스트

- **골든 테스트**: `tests/golden/`의 예제마다 네 단계의 출력과 실행 결과를 파일로 둔다. 출력이 바뀌면 실패하고, 의도한 변경이면 `UPDATE_GOLDEN=1 bun test`로 다시 쓴다. diff가 리뷰 대상이 된다.
- **기대 출력을 먼저**: 새 예제는 `stdout.txt`를 구현 전에 손으로 적는다.
- **오류 예제**: 단계마다 잘못된 입력과 기대 메시지를 둔다.
- 생성한 JavaScript는 `console`을 바꿔 끼워 실행해 출력을 모은다.

## 9. 작업 방식

사람이 설계와 결정을 쥐고, 코딩 에이전트가 구현한다. 에이전트가 지키는 규칙은 [AGENTS.md](../AGENTS.md)에 있다.

- 설계에 없는 선택은 에이전트가 선택지와 추천을 내고 사람이 정해 [DECISIONS.md](DECISIONS.md)에 남긴다.
- 사람이 따르지 않은 제안과, 틀렸던 것과 막은 장치도 같은 문서에 남긴다.

## 10. 원래 문법에서 달라진 것

**옮기며 바꾼 것**

- `β`(else if)의 철자는 `ELSEIF` 한 단어다.
- `W "," d`처럼 인자를 왼쪽부터 쌓는 LR 규칙은 재귀 하강에 맞게 `call` 하나로 합쳤다.
- 블록 안 문장(`T1`)과 함수 안 문장(`T2`)의 구분은 `block` 하나로 합치고, 위치 검사를 lowering으로 옮겼다.

**스택을 배우려고 더한 것**

| 더한 것 | 까닭 |
| ------- | ---- |
| 값 여러 개와 `PUSH`, `POP` | 원래 표에는 값을 쌓는 규칙이 없었다 |
| `TEMPLATE`, `A := S()` | 정의(설계도)와 사용(인스턴스)을 나눈다 |
| `BASE ->` | 다시 정의한 동작 안에서 원래 동작을 부른다 |
| `SELF.이름` | 인스턴스가 값(합, 최댓값)을 기억한다 |
| `PARAMETER` 줄 생략 | `POP`, `GET_SUM`에는 매개변수가 없다 |
| 인자에 숫자 | `PUSH(1)` |

## 11. 만든 순서

| 순서 | 작업 | 끝났다는 기준 |
| ---- | ---- | ------------- |
| 1 | 결정 | 렉서에 필요한 결정이 정해짐 |
| 2 | 렉서 | 원래 예제의 토큰이 고정됨 |
| 3 | 파서, AST, 오류 메시지 | 문장별 예제가 모두 파싱됨 |
| 4 | lowering, IR | 선언과 다시 대입, 위치 오류가 테스트로 잡힘 |
| 5 | 코드 생성, 런타임 | 원래 예제가 `10`을 출력 |
| 6 | CLI, 플레이그라운드, 배포 | 브라우저에서 단계별 화면과 한 걸음씩 실행이 보임 |
| 7 | 결정 기록 정리 | 결정과 따르지 않은 제안이 남음 |
| 8 | 스택 학습 | 학습 예제가 손으로 적은 출력대로 동작함 |

## 12. 화면: 컴파일과 실행을 눈으로 보기

```
┌─ ELOS playground ── 예제 ▾ ─────────────────────────────────────┐
│ 소개                                                            │
├─ ELOS 소스 (편집) ────────┬─ 실행·자동 재생·한 걸음 ────────────┤
│                           │ 지금 줄                             │
│                           │ 스택 그림 (위가 맨 위 값)           │
├─ 변수 (호출별) ───────────┼─ 출력 ──────────────────────────────┤
├─ 컴파일 과정: [토큰] [AST] [IR] [JS] ───────────────────────────┤
└─────────────────────────────────────────────────────────────────┘
```

### 12.1 컴파일 과정 보기

- **단계 탭**: 토큰, AST, IR, JavaScript. 입력을 고칠 때마다 다시 컴파일한다. 앞 단계까지만 성공하면 거기까지 보여 주고, 실패한 단계 탭에 오류를 띄운다.
- **양방향 강조**: 토큰, 노드, JavaScript 줄에 마우스를 올리면 해당 소스가 칠해지고, 소스에 커서를 두면 그 글자를 덮는 토큰과 노드가 칠해진다.
- **lowering 보이기**: IR 탭에서 처음 대입(`Declare`)과 다시 대입(`Assign`), 하나로 합친 호출(`CallMethod`)을 색으로 구분한다.
- **줄 대응**: JavaScript 줄 옆에 원래 ELOS 줄 번호를 단다.

### 12.2 실행 보기

- `compile(source, { trace: true })`는 문장마다 앞에 `__elos.step(줄, 변수, SELF)`를 넣는다. 실행은 한 번에 끝까지 돌려 기록을 모으고, 화면은 그 기록을 앞뒤로 넘긴다. 그래서 되감을 수 있다.
- 걸음마다 지금 줄, 호출 스택의 칸별 변수, 스택의 값과 필드와 메서드, 출력을 보여 준다. 메서드가 다루는 스택(`SELF`)을 표시한다.
- `실행`은 첫 걸음을 보여 주고, `자동 재생`은 일정한 간격으로 넘긴다.
- 걸음 10,000, 호출 깊이 100에서 멈춘다.
- 생성한 JavaScript는 `new Function`으로 실행한다. 입력이 페이지 밖으로 나가지 않는다.

### 12.3 예제 목록

`tests/golden/` 가운데 `title.txt`가 있는 폴더를 보여 준다. 테스트하는 예제와 보여 주는 예제가 같은 파일이다. "기본 문법"을 먼저, 숫자로 시작하는 "스택 배우기"를 그다음에 두고 첫 예제를 연다. `title.txt`가 없는 폴더는 테스트에만 쓴다.

### 12.4 배포

`main`에 올리면 GitHub Actions가 테스트하고 빌드해 GitHub Pages에 올린다.

## 13. 스택 학습

### 13.1 기본 문법

스택을 다시 정의하기 전에 보는 예제다.

| 예제 | 출력(줄마다) | 보는 것 |
| ---- | ------------ | ------- |
| [값과 계산](../tests/golden/basic-1-values/input.elos) | 20, ELOS | 대입, 계산 순서, 문자열, 출력 |
| [조건과 반복](../tests/golden/basic-2-loop/input.elos) | 15 | `WHILE`, `IF`, `ELSE` |
| [메서드](../tests/golden/sum/input.elos) | 10 | 원래 예제. 객체에 메서드 붙이고 부르기 |

### 13.2 배우는 순서

| 예제 | 출력(줄마다) | 학습자가 하는 것 |
| ---- | ------------ | ---------------- |
| [01-lifo](../tests/golden/01-lifo/input.elos) | 3, 2, 1 | 넣고 꺼내며 나중에 넣은 것이 먼저 나오는 것을 본다 |
| [02-undo](../tests/golden/02-undo/input.elos) | 30, 20, 20 | 스택이 쓰이는 곳을 본다: 되돌리기와 다시 하기 |
| [03-sum-stack](../tests/golden/03-sum-stack/input.elos) | 6, 10, 3, 3 | `PUSH`, `POP`을 다시 정의해 합을 늘 알게 한다. 인스턴스 둘의 값은 따로다 |
| [04-twice-stack](../tests/golden/04-twice-stack/input.elos) | 6, 4 | 넣기 전에 값을 바꾼다 |
| [05-postfix](../tests/golden/05-postfix/input.elos) | 14 | 새 동작을 보태 `3 4 + 2 *`를 계산한다 |
| [06-max-stack](../tests/golden/06-max-stack/input.elos) | 9, 3 | 보조 스택으로 최댓값을 기억한다. 꺼내면 이전 최댓값이 돌아와야 한다 |
| [07-peek](../tests/golden/07-peek/input.elos) | 2, PEEK_STACK(1, 2), 2, 1, PEEK_STACK(1) | `PEEK`을 만들어, 보기만 하는 것과 꺼내는 것을 비교한다 |

### 13.3 애니메이션

- 스택을 세로로 그린다. 위가 맨 위 값이다.
- 직전에 그린 것보다 값이 늘면 위에서 들어오고, 줄면 위로 빠진다.
- 인스턴스의 값(`TOTAL` 등)은 스택 아래에 보이고, 바뀌면 강조한다.
- 움직임을 줄이도록 설정한 사용자에게는 움직임 없이 보인다.
