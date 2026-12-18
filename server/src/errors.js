export class HttpError extends Error {
  constructor(status, message, field) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

export function errorHandler(error, _request, response, _next) {
  if (error instanceof HttpError) {
    return response.status(error.status).json({ message: error.message, field: error.field });
  }
  if (error.type === 'entity.parse.failed') {
    return response.status(400).json({ message: 'The request contains invalid JSON.' });
  }
  if (error.type === 'entity.too.large') {
    return response.status(413).json({ message: 'The request is too large.' });
  }
  console.error(error);
  return response.status(500).json({ message: 'Something went wrong. Please try again.' });
}
