import { HttpException, type HttpStatus } from '@nestjs/common';

export class ApiException extends HttpException {
  constructor(message: string, code: string, status: HttpStatus) {
    super({ success: false, message, code }, status);
  }
}
