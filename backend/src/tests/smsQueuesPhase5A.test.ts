import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import {
  buildDeadLetterDefaultJobOptions,
  buildDispatchDefaultJobOptions,
  buildReconciliationDefaultJobOptions,
  loadSmsQueueConfig,
  SMS_JOB_NAMES,
  SMS_QUEUE_NAMES,
} from "../modules/notifications/queues/notification-queues.config.js";
import {
  BullMqSmsNotificationProducer,
  buildSmsCorrelationId,
  buildSmsNotificationJobId,
} from "../modules/notifications/queues/sms-notification.queue.js";

const TEST_REDIS_URL =
  process.env.TEST_REDIS_URL || "redis://127.0.0.1:6389";

let producer: BullMqSmsNotificationProducer;

before(async () => {
  producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
});

after(async () => {
  await producer.close();
});

test("Queue names and job configuration match Phase 5A specification", () => {
  assert.equal(SMS_QUEUE_NAMES.DISPATCH, "sms-dispatch-queue");
  assert.equal(SMS_QUEUE_NAMES.DEAD_LETTER, "sms-dead-letter-queue");
  assert.equal(SMS_QUEUE_NAMES.RECONCILIATION, "sms-reconciliation-queue");

  assert.equal(SMS_JOB_NAMES.SEND_SMS, "send-sms");
  assert.equal(SMS_JOB_NAMES.DEAD_LETTER, "dead-letter");
  assert.equal(SMS_JOB_NAMES.RECONCILE_SMS, "reconcile-sms");

  const cfg = loadSmsQueueConfig({});
  assert.equal(cfg.dispatchAttempts, 5);
  assert.equal(cfg.dispatchBackoffDelayMs, 60_000);
  assert.equal(cfg.removeOnCompleteAgeSec, 86_400);
  assert.equal(cfg.removeOnCompleteCount, 10_000);
  assert.equal(cfg.removeOnFailAgeSec, 604_800);

  const dispatchOpts = buildDispatchDefaultJobOptions(cfg);
  assert.equal(dispatchOpts.attempts, 5);
  assert.deepEqual(dispatchOpts.backoff, {
    type: "exponential",
    delay: 60_000,
  });
  assert.deepEqual(dispatchOpts.removeOnComplete, {
    age: 86_400,
    count: 10_000,
  });
  assert.deepEqual(dispatchOpts.removeOnFail, { age: 604_800 });

  // DLQ and reconciliation queues do NOT inherit dispatch 5-attempt exponential retry config
  const dlqOpts = buildDeadLetterDefaultJobOptions();
  assert.equal(dlqOpts.attempts, 1);
  assert.equal(dlqOpts.backoff, undefined);

  const recOpts = buildReconciliationDefaultJobOptions();
  assert.equal(recOpts.attempts, 1);
  assert.equal(recOpts.backoff, undefined);
});

test("All three queues initialize cleanly and preserve deterministic jobId + correlationId", async () => {
  const dispatchQ = producer.getDispatchQueue();
  const dlq = producer.getDeadLetterQueue();
  const recQ = producer.getReconciliationQueue();

  assert.equal(dispatchQ.name, "sms-dispatch-queue");
  assert.equal(dlq.name, "sms-dead-letter-queue");
  assert.equal(recQ.name, "sms-reconciliation-queue");

  const notifId = `p5a_${Date.now()}`;
  const adminId = "admin_p5a";
  const expectedJobId = buildSmsNotificationJobId(notifId);
  const expectedCorrId = buildSmsCorrelationId(notifId);

  assert.equal(expectedJobId, `sms-notification-${notifId}`);
  assert.equal(expectedCorrId, `corr-${notifId}`);

  const enqueued = await producer.enqueue({
    notificationId: notifId,
    adminId,
  });
  assert.equal(enqueued.jobId, expectedJobId);
  assert.equal(enqueued.correlationId, expectedCorrId);
  assert.equal(enqueued.deduplicated, false);

  const job = await dispatchQ.getJob(expectedJobId);
  assert.ok(job);
  assert.deepEqual(job.data, {
    notificationId: notifId,
    adminId,
    correlationId: expectedCorrId,
  });
  // Verify no PII or credentials in Redis job data
  assert.equal((job.data as any).recipientPhone, undefined);
  assert.equal((job.data as any).messageBody, undefined);
  assert.equal((job.data as any).password, undefined);

  // Clean up test job
  await job.remove();
});

