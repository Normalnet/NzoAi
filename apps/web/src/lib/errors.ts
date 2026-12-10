export type ChatErrorCode =
  | "unauthorized:chat"
  | "unauthorized:session"
  | "unauthorized:organization"
  | "forbidden:subscription"
  | "forbidden:tokens"
  | "forbidden:superadmin"
  | "forbidden:insufficient_role"
  | "forbidden:membership"
  | "forbidden:chat"
  | "forbidden:model_inactive"
  | "forbidden:model_tier"
  | "not_found:chatbot"
  | "not_found:chat"
  | "rate_limit:chat"
  | "internal:error";

export class ChatSDKError extends Error {
  code: ChatErrorCode;
  statusCode: number;
  cause?: any;

  constructor(code: ChatErrorCode, message: string, statusCode: number = 400, cause?: any) {
    super(message);
    this.name = "ChatSDKError";
    this.code = code;
    this.statusCode = statusCode;
    this.cause = cause;
  }

  toResponse(): Response {
    return new Response(
      JSON.stringify({
        code: this.code,
        message: this.message,
        cause: this.cause,
      }),
      {
        status: this.statusCode,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
}
