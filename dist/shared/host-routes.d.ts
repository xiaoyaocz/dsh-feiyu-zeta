import type { Context } from '@deepseek-ai/cordis';
import type { IncomingMessage, ServerResponse } from 'node:http';
export interface Route {
    kind: 'exact' | 'prefix';
    path: string;
    handler(request: IncomingMessage, response: ServerResponse): void | Promise<void>;
}
export interface Routes {
    register(route: Route): () => void;
}
/** Custom Web routes must explicitly enforce DSH owner authentication. */
export declare function ownerRoutes(ctx: Context, server: Routes): Routes;
//# sourceMappingURL=host-routes.d.ts.map