import type { Request, Response, NextFunction } from 'express';

export function notFound(req: Request, res: Response) {
  res.status(404).json({ message: 'Not found' });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  let status = err.status || 500;
  let message = err.message || 'Server error';
  if (err.name === 'ValidationError') { status = 400; message = Object.values(err.errors).map((e: any) => e.message).join(', '); }
  if (err.name === 'CastError') { status = 400; message = 'Invalid id'; }
  if (err.code === 11000) { status = 409; message = `${Object.keys(err.keyValue || {}).join(', ') || 'Record'} already exists`; }
  if (err.name === 'MulterError') { status = 400; message = err.field || err.message; }
  if (err.type === 'entity.parse.failed') message = 'Invalid JSON';
  if (status >= 500) {
    console.error('Request failed', status, err.name);
    message = 'Server error. Please try again.';
  }
  res.status(status).json({ message });
}
