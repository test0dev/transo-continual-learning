var __runInitializers = (this && this.__runInitializers) || function (thisArg, initializers, value) {
    var useValue = arguments.length > 2;
    for (var i = 0; i < initializers.length; i++) {
        value = useValue ? initializers[i].call(thisArg, value) : initializers[i].call(thisArg);
    }
    return useValue ? value : void 0;
};
var __esDecorate = (this && this.__esDecorate) || function (ctor, descriptorIn, decorators, contextIn, initializers, extraInitializers) {
    function accept(f) { if (f !== void 0 && typeof f !== "function") throw new TypeError("Function expected"); return f; }
    var kind = contextIn.kind, key = kind === "getter" ? "get" : kind === "setter" ? "set" : "value";
    var target = !descriptorIn && ctor ? contextIn["static"] ? ctor : ctor.prototype : null;
    var descriptor = descriptorIn || (target ? Object.getOwnPropertyDescriptor(target, contextIn.name) : {});
    var _, done = false;
    for (var i = decorators.length - 1; i >= 0; i--) {
        var context = {};
        for (var p in contextIn) context[p] = p === "access" ? {} : contextIn[p];
        for (var p in contextIn.access) context.access[p] = contextIn.access[p];
        context.addInitializer = function (f) { if (done) throw new TypeError("Cannot add initializers after decoration has completed"); extraInitializers.push(accept(f || null)); };
        var result = (0, decorators[i])(kind === "accessor" ? { get: descriptor.get, set: descriptor.set } : descriptor[key], context);
        if (kind === "accessor") {
            if (result === void 0) continue;
            if (result === null || typeof result !== "object") throw new TypeError("Object expected");
            if (_ = accept(result.get)) descriptor.get = _;
            if (_ = accept(result.set)) descriptor.set = _;
            if (_ = accept(result.init)) initializers.unshift(_);
        }
        else if (_ = accept(result)) {
            if (kind === "field") initializers.unshift(_);
            else descriptor[key] = _;
        }
    }
    if (target) Object.defineProperty(target, contextIn.name, descriptor);
    done = true;
};
/** Host service for workspace-scoped continual learning and its automation controls. */
import { Service } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { installEngine, LearningConfigError } from "./engine.js";
import { learn } from "./learn.js";
import { readLearningAudit, readLearningAuditSources, readLearningMemorySnapshot } from "./audit.js";
let ContinualLearning = (() => {
    let _classSuper = TypertRemoteService;
    let _instanceExtraInitializers = [];
    let _catalog_decorators;
    let _audit_decorators;
    let _auditSources_decorators;
    let _memorySnapshot_decorators;
    let _watchChanges_decorators;
    let _update_decorators;
    return class ContinualLearning extends _classSuper {
        static {
            const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
            _catalog_decorators = [Remote('catalog')];
            _audit_decorators = [Remote('audit')];
            _auditSources_decorators = [Remote('auditSources')];
            _memorySnapshot_decorators = [Remote('memorySnapshot')];
            _watchChanges_decorators = [Remote({ mode: 'stream' })];
            _update_decorators = [Remote('update')];
            __esDecorate(this, null, _catalog_decorators, { kind: "method", name: "catalog", static: false, private: false, access: { has: obj => "catalog" in obj, get: obj => obj.catalog }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _audit_decorators, { kind: "method", name: "audit", static: false, private: false, access: { has: obj => "audit" in obj, get: obj => obj.audit }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _auditSources_decorators, { kind: "method", name: "auditSources", static: false, private: false, access: { has: obj => "auditSources" in obj, get: obj => obj.auditSources }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _memorySnapshot_decorators, { kind: "method", name: "memorySnapshot", static: false, private: false, access: { has: obj => "memorySnapshot" in obj, get: obj => obj.memorySnapshot }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _watchChanges_decorators, { kind: "method", name: "watchChanges", static: false, private: false, access: { has: obj => "watchChanges" in obj, get: obj => obj.watchChanges }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _update_decorators, { kind: "method", name: "update", static: false, private: false, access: { has: obj => "update" in obj, get: obj => obj.update }, metadata: _metadata }, null, _instanceExtraInitializers);
            if (_metadata) Object.defineProperty(this, Symbol.metadata, { enumerable: true, configurable: true, writable: true, value: _metadata });
        }
        config = __runInitializers(this, _instanceExtraInitializers);
        static inject = ['workspaceRegistry', 'sessions', 'sessionQuery', 'storageDomain', 'fs', 'sandboxPolicy', 'llm', 'remoteAccess'];
        static Config = z.object({
            minTurns: z.natural().min(1).default(10),
            minMinutes: z.natural().min(1).default(120),
            maxInputBytes: z.natural().min(4096).default(65_536),
            maxOutputTokens: z.natural().min(1).default(2048),
            timeoutMs: z.natural().min(1).default(60_000),
        });
        engine;
        /**
         * @param ctx - host services.
         * @param config - validated cadence and model limits.
         */
        constructor(ctx, config) {
            super(ctx, 'continualLearning');
            this.config = config;
        }
        async [Service.init]() {
            const changed = () => { this.ctx.emit('continualLearning/changed'); };
            this.engine = await installEngine(this.ctx, {
                minTurns: this.config.minTurns, minMinutes: this.config.minMinutes,
            }, request => learn(this.ctx, request, this.config), changed);
            this.ctx.effect(() => () => this.engine.dispose(), 'continualLearning: worker');
            this.ctx.on('domain/changed', (change) => {
                if (change.domain === 'workspace')
                    changed();
            });
        }
        /**
         * List continual-learning settings and progress for the caller’s workspaces.
         * @returns settings and progress for workspaces visible to the caller.
         */
        async catalog() {
            const rows = await this.engine.list();
            return { workspaces: rows.filter(row => this.ctx.remoteAccess.allows({ kind: 'workspace', id: row.workspaceId })) };
        }
        /**
         * Page through committed memory additions from readable chats in one workspace.
         * @param request - workspace and optional exclusive newest-first cursor.
         * @returns up to twenty audit receipts and an older-page cursor.
         */
        async audit(request) {
            return readLearningAudit(this.ctx, request);
        }
        /**
         * Read the cited user messages of one visible memory addition.
         * @param request - workspace and the selected receipt's session/event address.
         * @returns bounded redacted excerpts, with unavailable sources carrying no identity.
         */
        async auditSources(request) {
            return readLearningAuditSources(this.ctx, request);
        }
        /**
         * Read the current managed continual-learning memory block from AGENTS.local.md.
         * @param request - workspace identity.
         * @returns active preferences, workspace facts, and raw managed Markdown block.
         */
        async memorySnapshot(request) {
            return readLearningMemorySnapshot(this.ctx, request, this.config.maxInputBytes);
        }
        /**
         * Notify an observer once attached and whenever workspace learning changes.
         * Coalesces unread notifications. Aborting releases the event subscription.
         * @param signal - caller-owned stream lifetime.
         * @returns initial readiness followed by catalog invalidations.
         */
        async *watchChanges(signal) {
            let dirty = true;
            let wake;
            const stop = this.ctx.on('continualLearning/changed', () => { dirty = true; wake?.(); });
            const abort = () => { wake?.(); };
            signal.addEventListener('abort', abort, { once: true });
            try {
                while (!signal.aborted) {
                    if (dirty) {
                        dirty = false;
                        yield 'changed';
                        continue;
                    }
                    await new Promise((resolve) => { wake = resolve; });
                }
            }
            finally {
                stop();
                signal.removeEventListener('abort', abort);
            }
        }
        /**
         * Apply one switch or cadence change to its observed configuration revision.
         * @param request - workspace, last observed configuration revision, and fields to change.
         * @returns the saved workspace settings and current progress.
         */
        async update(request) {
            if (!this.ctx.remoteAccess.allows({ kind: 'workspace', id: request.workspaceId })) {
                throw new RemoteError('workspace/not-found', 'Unknown workspace', { workspaceId: request.workspaceId });
            }
            if (!Number.isSafeInteger(request.expectedRevision) || request.expectedRevision < 0
                || [request.minTurns, request.minMinutes].some(n => n !== undefined && (!Number.isSafeInteger(n) || n < 1))
                || (request.enabled === undefined && request.minTurns === undefined && request.minMinutes === undefined)) {
                throw new RemoteError('gateway/bad-request', 'Expected a positive integer cadence or a switch change.', {});
            }
            try {
                return await this.engine.update(request);
            }
            catch (error) {
                if (!(error instanceof LearningConfigError))
                    throw error;
                if (error.code === 'not-found')
                    throw new RemoteError('workspace/not-found', 'Unknown workspace', { workspaceId: request.workspaceId });
                throw new RemoteError('continual-learning/conflict', 'The workspace configuration changed.', {});
            }
        }
    };
})();
/** Manages the learning worker and access to the automation page's workspace settings. */
export default ContinualLearning;
//# sourceMappingURL=index.js.map