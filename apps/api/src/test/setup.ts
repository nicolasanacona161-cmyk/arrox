process.env.NODE_ENV = "test";
process.env.WOMPI_MODE = "mock";
process.env.WOMPI_EVENTS_SECRET = "test_events_secret_arrox";
process.env.JOBS_ENABLED = "false";
process.env.EMAIL_PROVIDER = "console";
process.env.WHATSAPP_ENABLED = "false";
process.env.LOG_LEVEL = process.env.TEST_LOG_LEVEL ?? "silent";

export const TEST_EVENTS_SECRET = process.env.WOMPI_EVENTS_SECRET;
