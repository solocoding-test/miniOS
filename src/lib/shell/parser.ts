export type TokenType =
  | "WORD"
  | "PIPE"
  | "REDIR_IN"
  | "REDIR_OUT"
  | "REDIR_APPEND"
  | "REDIR_ERR"
  | "SEMICOLON"
  | "AND"
  | "OR"
  | "LPAREN"
  | "RPAREN"
  | "END";

export interface Token {
  type: TokenType;
  value: string;
  position: number;
}

export interface Redirection {
  type: "in" | "out" | "append" | "err";
  filename: string;
}

export interface SimpleCommand {
  type: "simple";
  command: string;
  args: string[];
  redirects: Redirection[];
  background: boolean;
}

export interface Pipeline {
  type: "pipeline";
  commands: Array<SimpleCommand | Pipeline>;
}

export interface AndOr {
  type: "andor";
  left: AndOr | Pipeline | SimpleCommand;
  operator: "AND" | "OR";
  right: AndOr | Pipeline | SimpleCommand;
}

export interface CommandList {
  type: "list";
  commands: Array<AndOr | Pipeline | SimpleCommand>;
}

export type ASTNode = SimpleCommand | Pipeline | AndOr | CommandList;

export class Lexer {
  private input: string;
  private pos: number;
  private tokens: Token[];

  constructor(input: string) {
    this.input = input;
    this.pos = 0;
    this.tokens = [];
  }

  private peek(offset = 0): string {
    return this.input[this.pos + offset] || "";
  }

  private advance(): string {
    return this.input[this.pos++];
  }

  private isWhitespace(char: string): boolean {
    return /\s/.test(char);
  }

  private skipWhitespace(): void {
    while (this.pos < this.input.length && this.isWhitespace(this.peek())) {
      this.advance();
    }
  }

  private isWordChar(char: string): boolean {
    return (
      !this.isWhitespace(char) &&
      char !== "|" &&
      char !== ">" &&
      char !== "<" &&
      char !== ";" &&
      char !== "&" &&
      char !== "(" &&
      char !== ")"
    );
  }

  private readWord(): string {
    const start = this.pos;
    let inQuote: string | null = null;
    let result = "";

    while (this.pos < this.input.length) {
      const char = this.peek();

      if (inQuote) {
        if (char === inQuote) {
          this.advance();
          inQuote = null;
          continue;
        }
        if (char === "\\") {
          this.advance();
          const next = this.peek();
          if (next) {
            result += next;
            this.advance();
          }
          continue;
        }
        result += this.advance();
        continue;
      }

      if (char === "'" || char === '"') {
        inQuote = this.advance();
        continue;
      }

      if (char === "\\") {
        this.advance();
        const next = this.peek();
        if (next) {
          result += next;
          this.advance();
        }
        continue;
      }

      if (!this.isWordChar(char)) {
        break;
      }

      result += this.advance();
    }

    return result;
  }

  tokenize(): Token[] {
    while (this.pos < this.input.length) {
      this.skipWhitespace();

      if (this.pos >= this.input.length) break;

      const char = this.peek();

      if (char === "|") {
        this.advance();
        if (this.peek() === "|") {
          this.advance();
          this.tokens.push({ type: "OR", value: "||", position: this.pos - 2 });
        } else {
          this.tokens.push({ type: "PIPE", value: "|", position: this.pos - 1 });
        }
        continue;
      }

      if (char === ">") {
        this.advance();
        if (this.peek() === ">") {
          this.advance();
          this.tokens.push({ type: "REDIR_APPEND", value: ">>", position: this.pos - 2 });
        } else {
          this.tokens.push({ type: "REDIR_OUT", value: ">", position: this.pos - 1 });
        }
        continue;
      }

      if (char === "<") {
        this.advance();
        this.tokens.push({ type: "REDIR_IN", value: "<", position: this.pos - 1 });
        continue;
      }

      if (char === ";") {
        this.advance();
        this.tokens.push({ type: "SEMICOLON", value: ";", position: this.pos - 1 });
        continue;
      }

      if (char === "&") {
        this.advance();
        if (this.peek() === "&") {
          this.advance();
          this.tokens.push({ type: "AND", value: "&&", position: this.pos - 2 });
        } else {
          const start = this.pos - 1;
          this.skipWhitespace();
          if (
            this.pos >= this.input.length ||
            this.peek() === "|" ||
            this.peek() === ";" ||
            this.peek() === ")"
          ) {
            this.tokens.push({ type: "WORD", value: "&", position: start });
          } else {
            this.tokens.push({ type: "WORD", value: "&", position: start });
          }
        }
        continue;
      }

      if (char === "(") {
        this.advance();
        this.tokens.push({ type: "LPAREN", value: "(", position: this.pos - 1 });
        continue;
      }

      if (char === ")") {
        this.advance();
        this.tokens.push({ type: "RPAREN", value: ")", position: this.pos - 1 });
        continue;
      }

      if (this.isWordChar(char)) {
        const start = this.pos;
        const word = this.readWord();
        this.tokens.push({ type: "WORD", value: word, position: start });
        continue;
      }

      this.advance();
    }

    this.tokens.push({ type: "END", value: "", position: this.pos });
    return this.tokens;
  }
}

export class Parser {
  private tokens: Token[];
  private pos: number;
  private errors: string[];

  constructor(tokens: Token[]) {
    this.tokens = tokens;
    this.pos = 0;
    this.errors = [];
  }

  private current(): Token {
    return this.tokens[this.pos] || this.tokens[this.tokens.length - 1];
  }

  private peek(offset = 0): Token {
    return this.tokens[this.pos + offset] || this.tokens[this.tokens.length - 1];
  }

  private advance(): Token {
    return this.tokens[this.pos++] || this.tokens[this.tokens.length - 1];
  }

  private expect(type: TokenType): Token | null {
    const token = this.current();
    if (token.type === type) {
      return this.advance();
    }
    this.errors.push(`Expected ${type} but got ${token.type} at position ${token.position}`);
    return null;
  }

  parse(): ASTNode | null {
    const result = this.parseList();
    if (this.current().type !== "END") {
      this.errors.push(`Unexpected token: ${this.current().type}`);
    }
    return result;
  }

  private parseList(): CommandList | null {
    const commands: Array<AndOr | Pipeline | SimpleCommand> = [];

    while (this.current().type !== "END" && this.current().type !== "RPAREN") {
      const andor = this.parseAndOr();
      if (andor) {
        commands.push(andor);
      }

      if (this.current().type === "SEMICOLON") {
        this.advance();
      } else if (this.current().type === "AND") {
        break;
      } else if (this.current().type === "OR") {
        break;
      } else if (this.current().type !== "END" && this.current().type !== "RPAREN") {
        break;
      }
    }

    if (commands.length === 0) return null;
    if (commands.length === 1) {
      const single = commands[0];
      if (single.type !== "list") {
        return { type: "list", commands: [single] };
      }
      return single;
    }
    return { type: "list", commands };
  }

  private parseAndOr(): AndOr | Pipeline | SimpleCommand | null {
    let left = this.parsePipeline();
    if (!left) return null;

    while (this.current().type === "AND" || this.current().type === "OR") {
      const operator = this.advance().type as "AND" | "OR";
      const right = this.parsePipeline();
      if (!right) {
        this.errors.push("Expected expression after && or ||");
        break;
      }
      left = { type: "andor", left, operator, right };
    }

    return left;
  }

  private parsePipeline(): Pipeline | SimpleCommand | null {
    const commands: Array<SimpleCommand | Pipeline> = [];

    let cmd = this.parseSimpleCommand();
    if (!cmd) return null;
    commands.push(cmd);

    while (this.current().type === "PIPE") {
      this.advance();
      cmd = this.parseSimpleCommand();
      if (!cmd) {
        this.errors.push("Expected command after pipe");
        break;
      }
      commands.push(cmd);
    }

    if (commands.length === 1) {
      return commands[0];
    }

    return { type: "pipeline", commands };
  }

  private parseSimpleCommand(): SimpleCommand | null {
    const startPos = this.pos;

    let command = "";
    const args: string[] = [];
    const redirects: Redirection[] = [];
    let background = false;

    if (this.current().type === "WORD") {
      command = this.advance().value;
      args.push(command);
    } else if (this.current().type === "LPAREN") {
      this.advance();
      const subshell = this.parseList();
      this.expect("RPAREN");
      return null;
    } else {
      return null;
    }

    while (
      this.current().type === "WORD" ||
      this.current().type === "REDIR_IN" ||
      this.current().type === "REDIR_OUT" ||
      this.current().type === "REDIR_APPEND"
    ) {
      if (this.current().type === "WORD") {
        const word = this.current().value;
        
        if (word === "&") {
          this.advance();
          if (
            this.current().type === "END" ||
            this.current().type === "SEMICOLON" ||
            this.current().type === "PIPE" ||
            this.current().type === "RPAREN"
          ) {
            background = true;
            break;
          }
          args.push(word);
          continue;
        }

        args.push(this.advance().value);
        continue;
      }

      const redirType = this.current().type;
      this.advance();

      if (this.current().type !== "WORD") {
        this.errors.push("Expected filename after redirection");
        continue;
      }

      const filename = this.advance().value;

      let type: Redirection["type"];
      switch (redirType) {
        case "REDIR_IN":
          type = "in";
          break;
        case "REDIR_OUT":
          type = "out";
          break;
        case "REDIR_APPEND":
          type = "append";
          break;
        default:
          continue;
      }

      redirects.push({ type, filename });
    }

    if (this.current().type === "WORD" && this.current().value === "&") {
      this.advance();
      background = true;
    }

    return {
      type: "simple",
      command,
      args,
      redirects,
      background,
    };
  }

  getErrors(): string[] {
    return this.errors;
  }
}

export function parseCommand(input: string): { ast: ASTNode | null; errors: string[] } {
  const lexer = new Lexer(input);
  const tokens = lexer.tokenize();
  const parser = new Parser(tokens);
  const ast = parser.parse();
  return { ast, errors: parser.getErrors() };
}
