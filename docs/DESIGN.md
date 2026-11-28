# ELOS 재구현 설계 (초안)

> 초안이다. "결정 필요"(10절)의 항목을 사람이 정한 뒤 구현을 시작한다.

## 1. 무엇을 만드나

대학 컴파일러 수업에서 팀으로 설계한 교육용 언어 ELOS를 다시 만든다. 원래 목표는 "초심자를 위한 OOP 교육용 언어"였고, 당시 진행 상황은 문법과 파싱 테이블 완성, JFlex/Java CUP 스터디였다. 이번에는 ELOS 소스를 JavaScript로 바꾸는 컴파일러를 TypeScript로 만든다.

파이프라인은 네 단계다. 단계마다 출력을 파일로 고정해 두고 비교한다(골든 테스트, 8절).

```
소스(.elos) → 토큰 → AST → IR → JavaScript
```

AST에서 바로 JS를 찍지 않고 IR을 한 번 거친다. 이름 해석(선언인지 재할당인지, `SELF`가 무엇인지)을 IR로 내리는 단계(lowering)에서 끝내고, 코드 생성기는 IR을 글자로 옮기기만 한다.

### 하는 것

- 렉서, 재귀 하강 파서, AST, IR, JS 코드 생성기
- 원래 문법표(`docs/original/grammar-table.csv`)에 있는 문장 전부: 대입, 객체 생성, 메서드 정의와 호출, `PRINT`, `RETURN`, `IF`/`ELSE IF`/`ELSE`, `WHILE`, `break`/`continue`
- 줄 번호가 붙은 오류 메시지(무엇을 기대했고 무엇이 왔는지)
- 단계별 골든 테스트
- 소스를 붙여 넣으면 토큰, AST, IR, JS, 실행 결과를 보여주는 웹 페이지 한 장

### 하지 않는 것

- 상속과 다형성. 원래 목표에는 있었지만 문법표에 구문이 없다.
- 타입 검사. `PARAMETER : NUMBER : N1`의 타입 이름은 읽고 IR에 남기되 검사하지 않는다.
- 최적화
- 의존성. 런타임은 Node 22와 Bun만 쓰고 패키지를 설치하지 않는다(10절 D-7).

## 2. 원래 자료

| 파일 | 내용 |
| ---- | ---- |
| `docs/original/grammar-table.csv` | 원래 문법표. 왼쪽 열이 규칙의 오른쪽(RHS), 그 행의 기호 열이 줄여지는 비단말(LHS), 오른쪽 열들이 단말과 비단말 기호 범례다. |
| (공개하지 않음) 발표 자료 | 팀원 이름이 있어 저장소에 넣지 않는다. 예제 코드와 기호 범례만 이 문서로 옮긴다. |

원래 예제 코드(발표 자료에서 옮김, `↙`는 줄바꿈):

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

기대 출력: `10`

## 3. 토큰

원래 범례의 단말 기호를 그대로 옮기고, 범례에 없지만 규칙에 나오는 글자를 더했다.

| 원래 기호 | 뜻 | 토큰 | 글자 |
| --------- | -- | ---- | ---- |
| a | 대입 | `ASSIGN` | `:=` |
| b | 구분 | `COLON` | `:` |
| c | 줄바꿈 | `NEWLINE` | `\n` (빈 줄과 연속 줄바꿈은 하나로 합친다) |
| d | 식별자 | `IDENT` | 결정 필요 D-1 |
| e | 문자열 | `STRING` | `"..."` (결정 필요 D-2) |
| f | 비교 | `COMPARE` | 결정 필요 D-3 |
| g | 논리 | `LOGIC` | 결정 필요 D-3 |
| h | 부호 | (쓰는 규칙이 없다) | 결정 필요 D-4 |
| i | `+`, `-` | `ADD_OP` | `+`, `-` |
| j | `break`, `continue` | `JUMP` | `BREAK`, `CONTINUE` (결정 필요 D-1) |
| k | `*`, `/` | `MUL_OP` | `*`, `/` |
| l | 숫자 | `NUMBER_LIT` | 정수, 소수 |
| n | 타입 이름 | `TYPE` | `NUMBER` 등 (범례에 없다, 결정 필요 D-5) |
| α | 조건 시작 | `IF` | 결정 필요 D-1 |
| β | 다른 조건 | `ELSE_IF` | 결정 필요 D-1 |
| γ | 그 밖 | `ELSE` | 결정 필요 D-1 |
| Ω | 블록 끝 | `END` | `END` |
| (규칙 안의 글자) | 예약어 | 각각 | `PRINT`, `RETURN`, `STACK`, `TOP`, `SELF`, `FUNC_DEF`, `NAME`, `PARAMETER`, `WHILE` |
| (규칙 안의 글자) | 기호 | 각각 | `(`, `)`, `,`, `->` |

## 4. 문법

원래 표의 규칙을 EBNF로 다시 썼다. 괄호 안은 원래 비단말 기호다. 원래 표의 블록 안 문장(T1)과 함수 안 문장(T2)의 구분은, 함수 안에서만 `SELF`, `TOP`을 쓸 수 있다는 규칙으로 옮긴다(파서가 아니라 lowering에서 검사).

```ebnf
program        = { NEWLINE } , { statement } ;                       (* S0 *)
statement      = simple_stmt , NEWLINE                                (* B *)
               | compound_stmt ;                                      (* C *)

simple_stmt    = assign_stmt                                          (* D *)
               | method_call                                          (* E *)
               | self_call                                            (* S, R *)
               | "PRINT" , IDENT                                      (* F *)
               | "RETURN" , IDENT                                     (* G *)
               | JUMP ;                                               (* j *)

assign_stmt    = IDENT , ":=" , ( expr                                (* K *)
                                | method_call                         (* E *)
                                | stack_new                           (* L *)
                                | STRING                              (* e *)
                                | self_call                           (* S → U *)
                                | "TOP" ) ;                           (* V *)

stack_new      = "STACK" , "(" , [ IDENT ] , ")" ;                    (* L *)
method_call    = IDENT , "->" , call ;                                (* E *)
self_call      = "SELF" , "->" , call ;                               (* S *)
call           = IDENT , "(" , [ IDENT , { "," , IDENT } ] , ")" ;    (* W *)

compound_stmt  = if_stmt | while_stmt | func_def ;

if_stmt        = IF , ":" , cond , NEWLINE , block                    (* H1 *)
                 , { ELSE_IF , ":" , cond , NEWLINE , block }         (* H2 *)
                 , [ ELSE , NEWLINE , block ]                         (* H3 *)
                 , "END" , NEWLINE ;                                  (* H *)
while_stmt     = "WHILE" , ":" , cond , NEWLINE , block , "END" , NEWLINE ;   (* I *)

func_def       = IDENT , ":" , "FUNC_DEF" , NEWLINE                   (* Q1 *)
                 , "NAME" , ":" , IDENT , NEWLINE                     (* Q2 *)
                 , "PARAMETER" , ":" , param , { "," , param } , NEWLINE   (* Q3 *)
                 , "RETURN" , ":" , TYPE , NEWLINE                    (* Q4 *)
                 , block , "END" , NEWLINE ;                          (* Q *)
param          = TYPE , ":" , IDENT ;

block          = statement , { statement } ;                          (* T1, T2 *)

cond           = expr , COMPARE , expr                                (* P *)
               | "(" , cond , ")" , LOGIC , "(" , cond , ")" ;        (* P *)
expr           = term , { ADD_OP , term } ;                           (* K *)
term           = factor , { MUL_OP , factor } ;                       (* N *)
factor         = IDENT | NUMBER_LIT | "(" , expr , ")" ;              (* O *)
```

원래 표와 다르게 옮긴 곳:

- 원래 `"PARAMETER" b n b d` 와 `Q3 "," n b d`는 매개변수가 하나 이상이다. 매개변수가 없는 함수는 원래 문법으로 쓸 수 없다. 그대로 둔다(결정 필요 D-6).
- 원래 `W`는 `d "(" d`, `d "("`, `W "," d`로 인자를 왼쪽부터 쌓는 LR 모양이다. 재귀 하강에 맞게 `call` 하나로 합쳤다. 받는 언어는 같다.
- 원래 `T2`의 규칙(`R c T2`, `T2 T1` 등)은 함수 안 문장과 블록 안 문장이 섞이는 모든 순서를 허용한다. `block` 하나로 합치고 위치 검사를 lowering으로 옮겼다.

## 5. 의미와 JavaScript 대응

| ELOS | 뜻 | JavaScript |
| ---- | -- | ---------- |
| `X := 3 + 4` | 변수 대입. 처음이면 선언 | `let X = 3 + 4;` 그다음부터 `X = ...;` |
| `A := STACK()` | 빈 객체(스택)를 만든다 | `let A = __elos.stack();` |
| `A := STACK(X)` | X를 담은 스택을 만든다 | `let A = __elos.stack(X);` (결정 필요 D-8) |
| `A : FUNC_DEF ... END` | 객체 A에 메서드를 붙인다 | `A.SUM = function (N1, N2) { ... };` |
| `B := A -> SUM(N1, N2)` | A의 메서드를 부른다 | `B = A.SUM(N1, N2);` |
| `X := SELF -> F(Y)` | 메서드 안에서 자기 메서드를 부른다 | `X = this.F(Y);` |
| `X := TOP` | 메서드 안에서 자기 스택의 맨 위 값 | `X = __elos.top(this);` (결정 필요 D-8) |
| `PRINT X` | 출력 | `__elos.print(X);` |
| `RETURN X` | 값을 돌려준다 | `return X;` |
| `IF : (조건) ... END` | 조건문 | `if (...) { ... } else if (...) { ... } else { ... }` |
| `WHILE : (조건) ... END` | 반복 | `while (...) { ... }` |
| `BREAK`, `CONTINUE` | 반복 제어 | `break;`, `continue;` |
| `(P) AND (Q)` | 논리 | `(p) && (q)` |

ELOS 객체는 클래스가 아니라 만든 객체에 메서드를 직접 붙이는 방식(프로토타입 기반)이다. 그래서 JS의 객체와 `function`, `this`로 거의 그대로 옮겨진다.

런타임 `__elos`는 생성된 JS 맨 위에 한 번 넣는다(`stack`, `top`, `print`). 외부 모듈을 불러오지 않는다.

## 6. IR

AST와 JS 사이의 중간 표현이다. lowering에서 하는 일은 셋이다.

1. **스코프 해석**: 프로그램 스코프와 메서드 스코프마다 이름을 모아, 처음 대입은 `Declare`, 그다음은 `Assign`으로 나눈다. 매개변수는 선언된 것으로 본다.
2. **위치 검사**: `SELF`, `TOP`, `RETURN`이 메서드 밖에 있으면, `BREAK`, `CONTINUE`가 반복 밖에 있으면 오류.
3. **호출 정규화**: `A -> F(x)`와 `SELF -> F(x)`를 `CallMethod { target: Var("A") | Self, name, args }` 하나로 만든다.

```ts
type IrProgram = { body: IrStmt[] };
type IrStmt =
  | { kind: "Declare"; name: string; value: IrExpr; line: number }
  | { kind: "Assign"; name: string; value: IrExpr; line: number }
  | { kind: "DefineMethod"; target: string; name: string; params: { name: string; type: string }[]; returnType: string; body: IrStmt[]; line: number }
  | { kind: "Expr"; value: IrExpr; line: number }
  | { kind: "Print"; value: IrExpr; line: number }
  | { kind: "Return"; value: IrExpr; line: number }
  | { kind: "If"; branches: { cond: IrExpr; body: IrStmt[] }[]; otherwise: IrStmt[] | null; line: number }
  | { kind: "Loop"; cond: IrExpr; body: IrStmt[]; line: number }
  | { kind: "Jump"; to: "break" | "continue"; line: number };
type IrExpr =
  | { kind: "Num"; value: number }
  | { kind: "Str"; value: string }
  | { kind: "Var"; name: string }
  | { kind: "Binary"; op: string; left: IrExpr; right: IrExpr }
  | { kind: "NewStack"; init: IrExpr | null }
  | { kind: "Top" }
  | { kind: "CallMethod"; target: { kind: "Var"; name: string } | { kind: "Self" }; name: string; args: IrExpr[] };
```

IR은 JSON으로 그대로 덤프한다. 골든 테스트가 이 JSON을 비교한다.

## 7. 폴더

```
src/
  lexer.ts      소스 → Token[]
  parser.ts     Token[] → Ast (재귀 하강)
  ast.ts        AST 타입
  lower.ts      Ast → Ir (스코프, 위치 검사, 호출 정규화)
  ir.ts         IR 타입
  codegen.ts    Ir → JavaScript 문자열
  runtime.ts    __elos 런타임 소스
  compile.ts    네 단계를 잇는 진입점, 단계별 결과 반환
  errors.ts     ElosError(line, column, expected, found)
cli.ts          elos compile|run|dump <file>
web/index.html  플레이그라운드 한 장(빌드 없이 compile.ts를 번들 하나로)
tests/
  golden/<이름>/input.elos, tokens.txt, ast.json, ir.json, out.js, stdout.txt
  golden.test.ts  폴더를 돌며 단계별 출력을 비교
  errors.test.ts  잘못된 입력과 기대 오류 메시지
docs/
  DESIGN.md, DECISIONS.md, READING.md, original/
```

의존 방향: `lexer → parser → lower → codegen`. 앞 단계는 뒤 단계를 import하지 않는다.

## 8. 테스트

- **골든 테스트**: `tests/golden/` 아래 예제마다 네 단계의 출력과 실행 결과를 파일로 둔다. 출력이 바뀌면 테스트가 실패하고, 의도한 변경이면 `UPDATE_GOLDEN=1`로 다시 쓴다. diff가 리뷰 대상이 된다.
- **첫 예제**: 2절의 원래 예제(`sum`). 기대 출력 `10`.
- **문장별 예제**: 대입과 사칙연산 우선순위, 문자열, `IF`/`ELSE IF`/`ELSE`, `WHILE`과 `BREAK`/`CONTINUE`, `SELF ->` 호출, `STACK(X)`와 `TOP`, 논리 연산.
- **오류 예제**: `END` 빠짐, 메서드 밖 `SELF`, 반복 밖 `BREAK`, 알 수 없는 글자. 메시지에 줄 번호가 있어야 한다.
- 실행: `node --test` 또는 `bun test`. 생성된 JS는 `node:vm`으로 실행해 표준 출력을 모은다.

## 9. 사람의 몫

chat-client-blueprint와 같은 방식이다.

- 10절의 결정은 사람이 내리고 `docs/DECISIONS.md`에 남긴다.
- 단계가 끝날 때마다 에이전트가 `docs/READING.md`에 읽을 곳(파일:줄)을 적고, 사람이 읽고 자기 말로 한 줄 적는다.
- 따르지 않은 AI 제안을 `docs/DECISIONS.md` 끝 표에 남긴다.

## 10. 결정 필요

원래 구현 소스가 남아 있으면 그걸로 대부분 정해진다.

| ID | 질문 | 초안의 기본값 |
| -- | ---- | ------------- |
| D-1 | 식별자 규칙과 예약어 글자. `IF`/`ELSE IF`/`ELSE`(α, β, γ)와 `BREAK`/`CONTINUE`의 실제 철자, 대소문자 구분 | 대문자 예약어 `IF`, `ELSEIF`, `ELSE`, `BREAK`, `CONTINUE`. 식별자는 `[A-Za-z_][A-Za-z0-9_]*`, 대소문자 구분 |
| D-2 | 문자열 따옴표와 이스케이프 | 큰따옴표, `\"`와 `\\`만 |
| D-3 | 비교(f)와 논리(g) 연산자 글자 | 비교 `=`, `<>`, `<`, `<=`, `>`, `>=`. 논리 `AND`, `OR` |
| D-4 | 부호(h)는 어디에 쓰였나. 음수 리터럴인가 | 쓰지 않는다. 음수는 `0 - X` |
| D-5 | 타입 이름(n)의 목록 | `NUMBER`, `STRING`, `STACK`. 검사하지 않는다 |
| D-6 | 매개변수 없는 함수를 허용할까(원래 문법은 안 됨) | 원래대로 허용하지 않는다 |
| D-7 | 런타임: Node 22와 Bun 중 무엇을 기준으로 할까 | 둘 다에서 돌게, 테스트는 `node --test` |
| D-8 | `STACK`과 `TOP`의 정확한 뜻. 객체가 값 스택을 품는가, `STACK(X)`의 X는 첫 값인가 | 객체마다 내부 배열을 두고 `STACK(X)`는 X를 넣고 시작, `TOP`은 맨 위 값. 넣고 빼는 구문은 원래 문법에 없으므로 만들지 않는다 |
| D-9 | `IF`와 `WHILE` 뒤의 `:`(b)와 조건 사이 글자 | 원래 표대로 `WHILE : 조건` |

## 11. 하루 일정

| 순서 | 작업 | 끝났다는 기준 |
| ---- | ---- | ------------- |
| 1 | 10절 결정, 저장소 뼈대, 테스트 실행기 | `node --test`가 빈 테스트로 통과 |
| 2 | 렉서와 `tokens.txt` 골든 | 원래 예제의 토큰이 고정됨 |
| 3 | 파서, AST, `ast.json` 골든, 오류 메시지 | 문장별 예제가 모두 파싱됨 |
| 4 | lowering, IR, `ir.json` 골든 | 선언/재할당, 위치 오류가 테스트로 잡힘 |
| 5 | 코드 생성, 런타임, 실행 결과 골든 | 원래 예제가 `10`을 출력 |
| 6 | CLI, 플레이그라운드, README | 브라우저에서 예제를 붙여 넣고 실행됨 |
| 7 | READING.md 채우기, 결정 기록 정리 | 사람이 읽은 곳과 자기 말이 남음 |
