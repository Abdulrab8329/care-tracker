import { Request, Response } from 'express';
import { healthRouter } from './health';
import { notFoundHandler } from '../middleware/errorHandler';

describe('Health and System Routes (Unit Tests)', () => {
  it('GET /health route should execute without crashing and return health structure', async () => {
    const mockReq = {} as Request;
    let responseStatus: number | undefined;
    let responseBody: any;

    const mockRes = {
      status: (code: number) => {
        responseStatus = code;
        return mockRes;
      },
      json: (data: any) => {
        responseBody = data;
        return mockRes;
      },
    } as unknown as Response;

    // Retrieve the health router get handler
    const healthRoute = healthRouter.stack.find(
      (layer) => layer.route && layer.route.path === '/health'
    );
    expect(healthRoute).toBeDefined();

    const handler = healthRoute!.route!.stack[0].handle;
    await new Promise<void>((resolve) => {
      mockRes.json = (data: any) => {
        responseBody = data;
        resolve();
        return mockRes;
      };
      handler(mockReq, mockRes, () => resolve());
    });

    // Validates that it returns 200 (if DB connected) or 503 (if DB degraded)
    expect([200, 503]).toContain(responseStatus);
    expect(responseBody).toBeDefined();
    expect(responseBody).toHaveProperty('status');
    expect(responseBody).toHaveProperty('uptimeSeconds');
    expect(responseBody).toHaveProperty('database');
    expect(['connected', 'disconnected']).toContain(responseBody.database.status);
  });

  it('notFoundHandler should return structured 404', () => {
    const mockReq = {
      method: 'GET',
      originalUrl: '/v1/unknown',
      headers: { 'x-request-id': 'test-req-123' },
    } as unknown as Request;

    let responseStatus: number | undefined;
    let responseBody: any;

    const mockRes = {
      status: (code: number) => {
        responseStatus = code;
        return mockRes;
      },
      json: (data: any) => {
        responseBody = data;
        return mockRes;
      },
    } as unknown as Response;

    notFoundHandler(mockReq, mockRes);

    expect(responseStatus).toBe(404);
    expect(responseBody).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Endpoint not found: GET /v1/unknown',
        requestId: 'test-req-123',
      },
    });
  });
});
