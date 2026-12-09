/** Validation of plugin-owned JSON restored from a Session log. */
import { z } from 'zod';
import type { SessionId, SessionSeq, SessionEvent } from '@deepseek-ai/dsh-session/types';
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types';
import type { LearningRunId } from './types.ts';
declare const schemas: {
    'plugin:transo-continual-learning/start': z.ZodPipe<z.ZodObject<{
        runId: z.ZodPipe<z.ZodString, z.ZodTransform<LearningRunId, string>>;
        turn: z.ZodNumber;
        triggerSeq: z.ZodPipe<z.ZodNumber, z.ZodTransform<SessionSeq, number>>;
        startedAt: z.ZodNumber;
        minTurns: z.ZodNumber;
        minMinutes: z.ZodNumber;
        turnsAtStart: z.ZodNumber;
        triggerReason: z.ZodOptional<z.ZodEnum<{
            turns: "turns";
            interval: "interval";
        }>>;
    }, z.core.$strip>, z.ZodTransform<{
        runId: LearningRunId;
        turn: number;
        triggerSeq: SessionSeq;
        startedAt: number;
        minTurns: number;
        minMinutes: number;
        turnsAtStart: number;
    } | {
        triggerReason: "turns" | "interval";
        runId: LearningRunId;
        turn: number;
        triggerSeq: SessionSeq;
        startedAt: number;
        minTurns: number;
        minMinutes: number;
        turnsAtStart: number;
    }, {
        runId: LearningRunId;
        turn: number;
        triggerSeq: SessionSeq;
        startedAt: number;
        minTurns: number;
        minMinutes: number;
        turnsAtStart: number;
        triggerReason?: "turns" | "interval" | undefined;
    }>>;
    'plugin:transo-continual-learning/end': z.ZodPipe<z.ZodObject<{
        runId: z.ZodPipe<z.ZodString, z.ZodTransform<LearningRunId, string>>;
        turn: z.ZodNumber;
        triggerSeq: z.ZodPipe<z.ZodNumber, z.ZodTransform<SessionSeq, number>>;
        startedAt: z.ZodNumber;
        minTurns: z.ZodNumber;
        minMinutes: z.ZodNumber;
        turnsAtStart: z.ZodNumber;
        triggerReason: z.ZodOptional<z.ZodEnum<{
            turns: "turns";
            interval: "interval";
        }>>;
        finishedAt: z.ZodNumber;
        outcome: z.ZodEnum<{
            updated: "updated";
            unchanged: "unchanged";
            failed: "failed";
            cancelled: "cancelled";
        }>;
        pendingTurns: z.ZodNumber;
        addedPreferences: z.ZodNumber;
        addedFacts: z.ZodNumber;
        errorCode: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>, z.ZodTransform<{
        errorCode?: string;
        triggerReason?: "turns" | "interval";
        runId: LearningRunId;
        turn: number;
        triggerSeq: SessionSeq;
        startedAt: number;
        minTurns: number;
        minMinutes: number;
        turnsAtStart: number;
        finishedAt: number;
        outcome: "updated" | "unchanged" | "failed" | "cancelled";
        pendingTurns: number;
        addedPreferences: number;
        addedFacts: number;
    }, {
        runId: LearningRunId;
        turn: number;
        triggerSeq: SessionSeq;
        startedAt: number;
        minTurns: number;
        minMinutes: number;
        turnsAtStart: number;
        finishedAt: number;
        outcome: "updated" | "unchanged" | "failed" | "cancelled";
        pendingTurns: number;
        addedPreferences: number;
        addedFacts: number;
        triggerReason?: "turns" | "interval" | undefined;
        errorCode?: string | undefined;
    }>>;
    'plugin:transo-continual-learning/memory-change': z.ZodObject<{
        workspaceId: z.ZodPipe<z.ZodString, z.ZodTransform<WorkspaceId, string>>;
        runId: z.ZodPipe<z.ZodString, z.ZodTransform<LearningRunId, string>>;
        type: z.ZodEnum<{
            user_preference: "user_preference";
            workspace_fact: "workspace_fact";
        }>;
        text: z.ZodString;
        generatedBy: z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
        }, z.core.$strip>;
        sources: z.ZodArray<z.ZodObject<{
            sessionId: z.ZodPipe<z.ZodString, z.ZodTransform<SessionId, string>>;
            seq: z.ZodPipe<z.ZodNumber, z.ZodTransform<SessionSeq, number>>;
            start: z.ZodNumber;
            end: z.ZodNumber;
        }, z.core.$strip>>;
    }, z.core.$strip>;
    'plugin:transo-continual-learning/request': z.ZodObject<{
        runId: z.ZodOptional<z.ZodPipe<z.ZodString, z.ZodTransform<LearningRunId, string>>>;
        inputFormat: z.ZodUnion<readonly [z.ZodLiteral<1>, z.ZodLiteral<2>]>;
        system: z.ZodString;
        existing: z.ZodObject<{
            preferences: z.ZodArray<z.ZodString>;
            facts: z.ZodArray<z.ZodString>;
        }, z.core.$strip>;
        sources: z.ZodArray<z.ZodObject<{
            sessionId: z.ZodPipe<z.ZodString, z.ZodTransform<SessionId, string>>;
            seq: z.ZodPipe<z.ZodNumber, z.ZodTransform<SessionSeq, number>>;
            start: z.ZodNumber;
            end: z.ZodNumber;
        }, z.core.$strip>>;
        config: z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
        }, z.core.$loose>;
    }, z.core.$strip>;
};
type RecordName = keyof typeof schemas;
type LearningRecord = {
    [K in RecordName]: {
        readonly type: K;
        readonly seq: SessionSeq;
        readonly time: number;
        readonly ignorable: true;
        readonly data: z.output<(typeof schemas)[K]>;
    };
}[RecordName];
/**
 * Validate a durable plugin record before audit or trajectory consumers use it.
 * @param event - live or restored Session event.
 * @returns the validated record, or undefined for unknown or malformed data.
 */
export declare function readLearningRecord(event: SessionEvent): LearningRecord | undefined;
export {};
//# sourceMappingURL=records.d.ts.map