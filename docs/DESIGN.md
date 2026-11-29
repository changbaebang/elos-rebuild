# ELOS 재구현 설계 (초안)

> 초안이다. "결정 필요"(10절)의 항목을 사람이 정한 뒤 구현을 시작한다.

## 1. 무엇을 만드나

대학 컴파일러 수업에서 팀으로 설계한 교육용 언어 ELOS를 다시 만든다. 원래 목표는 "초심자를 위한 OOP 교육용 언어"였고, 당시 진행 상황은 문법과 파싱 테이블 완성, JFlex/Java CUP 스터디였다. 이번에는 ELOS 소스를 JavaScript로 바꾸는 컴파일러를 TypeScript로 만든다.

**목적**(2026-11-29): ELOS는 자료구조를 이해하려는 학습자를 위한 언어다. 기본 자료구조의 동작을 직접 다시 정의해 기능을 보태고, 값이 들어가고 나가는 것을 눈으로 본다. 첫 대상은 스택이며 13절에서 다룬다. 4~6절은 원래 문법표를 옮긴 것이고, 13절이 그 위에 더한 것이다.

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

- 설계도끼리의 상속. 설계도가 기본 `STACK`의 동작을 다시 정의하는 것은 한다(13절).
- 스택 밖의 자료구조(큐, 연결 리스트, 트리 등). 스택을 끝낸 뒤에 정한다.
- 타입 검사. `PARAMETER : NUMBER : N1`의 타입 이름은 읽고 IR에 남기되 검사하지 않는다.
- 최적화
- 의존성. Bun과 TypeScript, 브라우저 기본 API만 쓴다(DECISIONS.md D-7, D-10).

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
  span.ts       Span(줄, 칸, 시작, 끝). 모든 토큰과 노드가 가진다
  lexer.ts      소스 → Token[]
  parser.ts     Token[] → Ast (재귀 하강)
  ast.ts        AST 타입
  lower.ts      Ast → Ir (스코프, 위치 검사, 호출 정규화)
  ir.ts         IR 타입
  codegen.ts    Ir → JavaScript 문자열과 줄 대응표
  runtime.ts    __elos 런타임 소스
  compile.ts    네 단계를 잇는 진입점, 단계별 결과 반환
  errors.ts     ElosError(stage, span, expected, found)
  cli.ts        bun run elos compile|run|dump <file>
web/
  index.html    플레이그라운드 한 장
  main.ts       화면(12절). src/compile.ts만 import한다
scripts/dev.ts  web/을 띄우고 main.ts를 요청마다 번들(의존성 없음)
tests/
  golden/<이름>/input.elos, stdout.txt, tokens.txt, ast.json, ir.json, out.js
  golden.test.ts  폴더를 돌며 단계별 출력을 비교
  errors.test.ts  잘못된 입력과 기대 오류 메시지
docs/
  DESIGN.md, DECISIONS.md, original/
```

의존 방향: `lexer → parser → lower → codegen`. 앞 단계는 뒤 단계를 import하지 않는다.

## 8. 테스트

- **골든 테스트**: `tests/golden/` 아래 예제마다 네 단계의 출력과 실행 결과를 파일로 둔다. 출력이 바뀌면 테스트가 실패하고, 의도한 변경이면 `UPDATE_GOLDEN=1`로 다시 쓴다. diff가 리뷰 대상이 된다.
- **첫 예제**: 2절의 원래 예제(`sum`). 기대 출력 `10`.
- **문장별 예제**: 대입과 사칙연산 우선순위, 문자열, `IF`/`ELSE IF`/`ELSE`, `WHILE`과 `BREAK`/`CONTINUE`, `SELF ->` 호출, `STACK(X)`와 `TOP`, 논리 연산.
- **오류 예제**: `END` 빠짐, 메서드 밖 `SELF`, 반복 밖 `BREAK`, 알 수 없는 글자. 메시지에 줄 번호가 있어야 한다.
- 실행: `bun test`. 생성된 JS는 `__elos.print`를 가로채는 런타임으로 실행해 출력을 모은다.

## 9. 사람의 몫

chat-client-blueprint와 같은 방식이다.

- 10절의 결정은 사람이 내리고 `docs/DECISIONS.md`에 남긴다.
- 따르지 않은 AI 제안을 `docs/DECISIONS.md` 끝 표에 남긴다.

## 10. 결정 필요

질문과 초안의 기본값은 [DECISIONS.md](DECISIONS.md)에 있다. 사람이 그 파일에서 정한다. 원래 구현 소스가 남아 있으면 그것으로 대부분 정해진다.

## 11. 하루 일정

| 순서 | 작업 | 끝났다는 기준 |
| ---- | ---- | ------------- |
| 1 | DECISIONS.md 결정 (뼈대는 이미 있다) | `bun test` 통과, 결정 필요 항목이 모두 `정함` |
| 2 | 렉서와 `tokens.txt` 골든 | 원래 예제의 토큰이 고정됨 |
| 3 | 파서, AST, `ast.json` 골든, 오류 메시지 | 문장별 예제가 모두 파싱됨 |
| 4 | lowering, IR, `ir.json` 골든 | 선언/재할당, 위치 오류가 테스트로 잡힘 |
| 5 | 코드 생성, 런타임, 실행 결과 골든 | 원래 예제가 `10`을 출력 |
| 6 | CLI, 플레이그라운드(12절), README | 브라우저에서 단계별 화면과 한 걸음씩 실행이 보임 |
| 7 | 결정 기록 정리 | 결정과 따르지 않은 제안이 DECISIONS.md에 남음 |

## 12. 화면: 컴파일과 실행을 눈으로 보기

컴파일러는 결과만 보면 "JS가 나왔다"로 끝난다. 이 페이지는 **각 단계가 원래 소스의 어느 글자에서 왔는지**와 **생성된 JS가 실행되며 무엇이 바뀌는지**를 보여준다. 두 가지 모두 Span(7절)과 줄 대응표(`lineMap`) 덕분에 가능하다.

```
┌─ 예제 ▾ ─────────────┬─ [토큰] [AST] [IR] [JS] ──────────────────────┐
│ ELOS 소스 (편집)      │ 고른 단계의 출력                               │
│                       │                                                │
│  A := STACK()         │  토큰: 소스 순서대로 칩. 종류별 색             │
│  A : FUNC_DEF   ◀─────┼─▶ AST: 접었다 펴는 트리                         │
│    NAME : SUM         │  IR:  트리. Declare/Assign, Self를 색으로 구분  │
│    ...                │  JS:  생성된 코드                               │
│                       │                                                │
│  (오류는 해당 줄에     │  어느 패널이든 마우스를 올리면 왼쪽 소스의     │
│   밑줄과 메시지)       │  같은 범위가 칠해지고, 반대도 된다             │
├───────────────────────┴────────────────────────────────────────────────┤
│ 실행  [▶ 실행] [⏮] [◀ 한 걸음] [한 걸음 ▶] [⏭]   걸음 7 / 23            │
│ ┌ 지금 줄 ───────┐ ┌ 변수 ─────────┐ ┌ 객체 ──────────────┐ ┌ 출력 ─┐  │
│ │ B := A -> SUM( │ │ N1 = 4        │ │ A  스택: []         │ │ 10    │  │
│ │ (소스에 강조)   │ │ N2 = 6        │ │    메서드: SUM      │ │       │  │
│ └────────────────┘ │ 호출: A.SUM   │ └────────────────────┘ └───────┘  │
│                    └───────────────┘                                    │
└─────────────────────────────────────────────────────────────────────────┘
```

### 12.1 컴파일 과정 보기

- **단계 탭**: 토큰, AST, IR, JS. 입력을 고칠 때마다 다시 컴파일한다. 앞 단계까지만 성공하면 거기까지 보여주고, 실패한 단계 탭에 오류를 띄운다(`CompileResult`가 단계별로 채워지는 이유).
- **양방향 강조**: 토큰 칩, AST 노드, IR 노드, JS 줄에 마우스를 올리면 그 Span이 왼쪽 소스에서 칠해진다. 소스의 글자를 고르면 그 글자를 덮는 토큰과 노드가 칠해진다.
- **lowering 보이기**: IR 탭에서 AST에서 바뀐 것을 색으로 표시한다. 처음 대입이 `Declare`가 된 것, `A -> F`와 `SELF -> F`가 `CallMethod` 하나가 된 것. 이 언어에서 컴파일러가 "판단"한 곳이 여기다.
- **JS 줄 대응**: JS 줄 옆 여백에 원래 ELOS 줄 번호를 단다(`lineMap`).

### 12.2 실행 보기

- `compile(source, { trace: true })`는 문장마다 앞에 `__elos.step(줄, 스코프)`를 넣은 JS를 만든다. 실행하면 런타임이 걸음마다 그때의 줄, 변수, 객체(스택 내용과 붙은 메서드), 호출 깊이, 출력을 기록한다.
- 실행은 한 번에 끝까지 돌려 기록을 모으고, 화면은 그 기록을 앞뒤로 넘긴다. 그래서 되감기가 된다. 무한 반복을 막으려고 걸음 수 상한(예: 10,000)을 둔다.
- 걸음마다: 왼쪽 소스의 지금 줄 강조, JS 탭의 대응 줄 강조, 변수 표, 객체 카드(`STACK`의 값 목록과 메서드 이름), 호출 스택(`A.SUM` 안에 들어가면 한 칸 깊어진다), 출력.
- 생성된 JS는 `new Function`으로 실행한다. 사용자 입력이 페이지 밖으로 나가지 않는다.

### 12.3 예제 목록

`tests/golden/` 아래 예제를 그대로 드롭다운에 넣는다. 테스트하는 예제와 보여주는 예제가 같다. 제목은 폴더의 `title.txt`이고, 숫자로 시작하는 학습 예제(13절)를 먼저, 나머지를 컴파일러 예제로 묶는다(D-52).

### 12.4 배포

GitHub Pages에 정적 파일로 올린다(DECISIONS.md D-11). 이력서와 지원서에는 이 페이지 링크를 쓴다.

## 13. 스택 학습: 설계도, 재정의, 애니메이션

> 2026-11-29에 더했다(DECISIONS.md D-41~D-54).

### 13.1 배우는 순서

| 순서 | 학습자가 하는 것 | 예제 |
| ---- | ---------------- | ---- |
| 1 | 기본 스택에 넣고 꺼내며 나중에 넣은 것이 먼저 나오는 것을 본다 | `01-lifo` |
| 2 | 스택이 어디에 쓰이는지 본다: 되돌리기와 다시 하기 | `02-undo` |
| 3 | `PUSH`, `POP`을 다시 정의해 합을 늘 알고 있게 한다. 인스턴스 둘의 값은 따로다 | `03-sum-stack` |
| 4 | 넣는 값을 바꾼다: 두 배로 넣기 | `04-twice-stack` |
| 5 | 새 동작을 보탠다: 후위 표기 계산기 | `05-postfix` |
| 6 | 보조 스택으로 최댓값을 기억한다 | `06-max-stack` |

### 13.2 문법에 더하는 것

```ebnf
template_def  = IDENT , ":" , "TEMPLATE" , ":" , "STACK" , NEWLINE ;           (* 문장 *)
field_init    = IDENT , "." , IDENT , ":=" , ( NUMBER_LIT | STRING | "STACK" , "(" , ")" ) , NEWLINE ;   (* 문장 *)
field_assign  = "SELF" , "." , IDENT , ":=" , expr , NEWLINE ;                 (* 문장 *)
factor        = IDENT | NUMBER_LIT | "SELF" , "." , IDENT | "(" , expr , ")" ;
new_instance  = IDENT , "(" , ")" ;                          (* ":=" 의 오른쪽 *)
base_call     = "BASE" , "->" , call ;                       (* 문장, ":=" 의 오른쪽 *)
call          = IDENT , "(" , [ arg , { "," , arg } ] , ")" ;
arg           = IDENT | NUMBER_LIT ;
func_def      = IDENT , ":" , "FUNC_DEF" , NEWLINE
                , "NAME" , ":" , IDENT , NEWLINE
                , [ "PARAMETER" , ":" , param , { "," , param } , NEWLINE ]
                , "RETURN" , ":" , TYPE , NEWLINE
                , block , "END" , NEWLINE ;
```

새 토큰은 `TEMPLATE`, `BASE`, `.`이다.

### 13.3 뜻

| ELOS | 뜻 |
| ---- | -- |
| `S : TEMPLATE : STACK` | `STACK`을 바탕으로 한 설계도 `S`. 설계도에는 값을 넣거나 메서드를 부를 수 없다 |
| `S.TOTAL := 0` | 설계도의 처음 값. 숫자, 문자열, 빈 `STACK()`(인스턴스마다 새로 만든다) |
| `S : FUNC_DEF` … `END` | 설계도의 메서드. `PUSH`, `POP`이라는 이름은 기본 동작을 다시 정의한다 |
| `A := S()` | 빈 스택 인스턴스를 만들고 처음 값을 복사한다 |
| `A -> PUSH(1)`, `X := A -> POP()` | 다시 정의했으면 그 메서드, 아니면 기본 동작 |
| `BASE -> PUSH(X)` | 메서드 안에서 다시 정의하기 전의 기본 동작 |
| `SELF -> POP()` | 메서드 안에서 자기 메서드. 다시 정의한 것이 있으면 그것 |
| `SELF.TOTAL` | 메서드 안에서 자기 인스턴스의 값 |

- 처음 값과 메서드는 첫 인스턴스를 만드는 줄보다 앞에 쓴다.
- 설계도 선언, 처음 값, 설계도 메서드는 블록 밖에만 쓴다.
- `SELF.이름`은 그 설계도에 처음 값이 있어야 한다. 메서드 밖에서는 인스턴스의 값을 읽거나 쓸 수 없다.
- `BASE`는 메서드 안에서 `PUSH`, `POP`만 부른다.
- 빈 스택의 `POP`, `TOP`과 값 없는 `PUSH`는 줄 번호가 있는 실행 오류다.
- `PRINT`는 스택을 `STACK(1, 2, 3)`처럼, 설계도의 인스턴스는 `SUM_STACK(1, 2, 3)`처럼 보인다. 오른쪽이 맨 위다.
- `A := STACK()`과 인스턴스에 `FUNC_DEF`를 붙이는 원래 방식(2절의 예제)은 그대로 동작한다.

### 13.4 예제

예제는 `tests/golden/`에 있고, 기대 출력과 비교하며 플레이그라운드의 목록이 된다. 아래 출력은 구현 전에 손으로 계산한 값이다.

| 예제 | 기대 출력(줄마다) | 학습 요점 |
| ---- | ----------------- | --------- |
| [01-lifo](../tests/golden/01-lifo/input.elos) | 3, 2, 1 | 후입선출 |
| [02-undo](../tests/golden/02-undo/input.elos) | 30, 20, 20 | 가장 최근 일을 먼저 되돌린다 |
| [03-sum-stack](../tests/golden/03-sum-stack/input.elos) | 6, 10, 3, 3 | 재정의, 상태, 인스턴스 |
| [04-twice-stack](../tests/golden/04-twice-stack/input.elos) | 6, 4 | 넣기 전에 값 바꾸기 |
| [05-postfix](../tests/golden/05-postfix/input.elos) | 14 | `3 4 + 2 *`를 스택으로 계산 |
| [06-max-stack](../tests/golden/06-max-stack/input.elos) | 9, 3 | 꺼내면 이전 최댓값이 돌아와야 해서 스택이 하나 더 필요하다 |

### 13.5 애니메이션

- 걸음을 넘길 때 객체 카드의 스택을 세로로 그린다. 위가 맨 위 값이다.
- 직전 걸음보다 값이 늘면 위에서 들어오고, 줄면 위로 빠지는 움직임을 보인다.
- 인스턴스의 값(`TOTAL` 등)은 스택 옆에 보이고, 바뀌면 강조한다.
- 자동 재생과 멈춤을 더한다. 움직임을 줄이도록 설정한 사용자에게는 움직임 없이 보인다.
