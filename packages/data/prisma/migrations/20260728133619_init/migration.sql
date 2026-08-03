-- CreateTable
CREATE TABLE "admin_user" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastLoginAt" DATETIME
);

-- CreateTable
CREATE TABLE "app_setting" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "audit_event" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "action" TEXT NOT NULL,
    "detail" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" TEXT,
    CONSTRAINT "audit_event_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "admin_user" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "quiz" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'pt-BR',
    "defaultTimeSec" INTEGER NOT NULL DEFAULT 20,
    "defaultPoints" INTEGER NOT NULL DEFAULT 100,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "question" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "prompt" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "timeSec" INTEGER,
    "points" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "quizId" TEXT NOT NULL,
    CONSTRAINT "question_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "quiz" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "question_option" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "text" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL,
    "questionId" TEXT NOT NULL,
    CONSTRAINT "question_option_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "question" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "game_run" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gameId" TEXT NOT NULL,
    "playerName" TEXT NOT NULL,
    "wallet" TEXT,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME,
    "durationMs" INTEGER,
    "quizId" TEXT,
    "seasonId" TEXT,
    CONSTRAINT "game_run_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "quiz" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "game_run_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "ranking_season" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "run_question" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sourceQuestionId" TEXT,
    "prompt" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "timeSec" INTEGER NOT NULL,
    "points" INTEGER NOT NULL,
    "optionsJson" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    CONSTRAINT "run_question_runId_fkey" FOREIGN KEY ("runId") REFERENCES "game_run" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "response" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "chosenPosition" INTEGER,
    "isCorrect" BOOLEAN NOT NULL DEFAULT false,
    "answerMs" INTEGER,
    "pointsAwarded" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "runId" TEXT NOT NULL,
    "runQuestionId" TEXT NOT NULL,
    CONSTRAINT "response_runId_fkey" FOREIGN KEY ("runId") REFERENCES "game_run" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "response_runQuestionId_fkey" FOREIGN KEY ("runQuestionId") REFERENCES "run_question" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "run_score" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "points" INTEGER NOT NULL DEFAULT 0,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "correct" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "runId" TEXT NOT NULL,
    CONSTRAINT "run_score_runId_fkey" FOREIGN KEY ("runId") REFERENCES "game_run" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ranking_season" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" DATETIME
);

-- CreateIndex
CREATE UNIQUE INDEX "admin_user_username_key" ON "admin_user"("username");

-- CreateIndex
CREATE INDEX "audit_event_action_createdAt_idx" ON "audit_event"("action", "createdAt");

-- CreateIndex
CREATE INDEX "question_quizId_idx" ON "question"("quizId");

-- CreateIndex
CREATE UNIQUE INDEX "question_quizId_position_key" ON "question"("quizId", "position");

-- CreateIndex
CREATE INDEX "question_option_questionId_idx" ON "question_option"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "question_option_questionId_position_key" ON "question_option"("questionId", "position");

-- CreateIndex
CREATE INDEX "game_run_gameId_status_idx" ON "game_run"("gameId", "status");

-- CreateIndex
CREATE INDEX "game_run_seasonId_idx" ON "game_run"("seasonId");

-- CreateIndex
CREATE INDEX "run_question_runId_idx" ON "run_question"("runId");

-- CreateIndex
CREATE UNIQUE INDEX "run_question_runId_position_key" ON "run_question"("runId", "position");

-- CreateIndex
CREATE INDEX "response_runId_idx" ON "response"("runId");

-- CreateIndex
CREATE UNIQUE INDEX "response_runId_runQuestionId_key" ON "response"("runId", "runQuestionId");

-- CreateIndex
CREATE UNIQUE INDEX "run_score_runId_key" ON "run_score"("runId");

-- CreateIndex
CREATE INDEX "run_score_points_durationMs_idx" ON "run_score"("points", "durationMs");

-- CreateIndex
CREATE INDEX "ranking_season_gameId_isActive_idx" ON "ranking_season"("gameId", "isActive");
