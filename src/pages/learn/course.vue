<template>
  <AppChassis class="growth-course-chassis" active="me">
    <view class="learning-course" :class="{ 'learning-course--tray-note': courseTrayVisible && !!submitNote }">
      <view v-if="displayCourse && displayCompleted && !error" class="course-result-header">
        <view class="course-result-header__close nx-design-glass" role="button" tabindex="0" :aria-label="auditCopy.close" @click="navBack(courseBack)">
          <LiquidGlass :radius="22" tone="navigation" />
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </view>
        <text class="course-result-header__title">{{ displayCourse.title }}</text>
      </view>
      <SubPageHeader v-else design :back="courseBack" :title="displayCourse?.title" />
      <GrowthProgress v-if="displayCourse && !displayCompleted && !error" class="course-read-progress" :value="displayCourse.progress" :label="displayCourse.title" />
      <view v-if="loading && !displayCourse" class="course-state" role="status"><text>{{ t.learning.courseLoading }}</text></view>
      <!-- Nothing else to show (03 §3.4 整页): one centred result. A refusal's next step is 联系客服 (03 §3.4 无权限); a link
           without a course id goes back to the course center; any other failure gets the page's one 重新加载, busy while
           its read runs and dimmed with the reason under it inside a 429 window (03 §3.1, §3.5.2). -->
      <view v-else-if="error" class="course-state" role="alert" aria-live="assertive">
        <EmptyState v-if="courseDenial" kind="locked-or-no-permission" page :title="courseDenial === 'unknown' ? t.rewards.readDeniedShort : t.geoPolicyShort[courseDenial]">
          <NxButton class="course-state__support" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
        </EmptyState>
        <EmptyState v-else-if="error === 'courseIdMissing'" kind="empty-list" page :title="errorText" :cta-label="t.learning.centerTitle" @cta="backToCourses" />
        <EmptyState v-else kind="recoverable-error" page :title="errorText" :cta-label="t.ui.reload" :cta-busy="loading" :cta-disabled="courseCooling" :cta-note="courseCooling ? t.ui.refreshFailed : undefined" @cta="retryCourse" />
      </view>
      <view v-else-if="displayCourse && displayCompleted" class="course-completed">
        <view class="course-result" role="status" aria-live="polite">
          <view class="course-result__badge" aria-hidden="true"><svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10" /></svg></view>
          <text class="course-result__title">{{ displayCourse.questions.length ? completionCopy.quizPassed : t.learning.resultPassed }}</text>
          <text data-testid="learning-result-details" class="course-result__summary" :aria-label="[completionSummary, attemptsLine, rewardStatusLine].filter(Boolean).join(' · ')">{{ completionSummary }}</text>
          <text v-if="displayResultDetails" class="course-result__reward" :class="{ 'course-result__reward--pending': !displayResultDetails.rewardGranted }">{{ completionReward }}</text>
        </view>
        <view class="course-next-section">
          <view v-if="recommendedNext" class="course-next nx-tint">
            <text class="course-next__label">{{ auditCopy.nextCourse }}</text>
            <text class="course-next__title">{{ recommendedNext.title }}</text>
            <view class="course-next__meta"><text>{{ nextCourseMeta }} · {{ completionCopy.reward }} </text><text class="course-next__reward">{{ formatAmount(recommendedNext.rewardNex) }} UVT</text></view>
            <NxButton data-testid="learning-next-course" class="course-next__cta" variant="primary" :label="completionCopy.startNext" @click="openNextCourse" />
          </view>
          <view v-else-if="nextLoading" class="course-next-state" role="status"><text>{{ completionCopy.nextLoading }}</text></view>
          <view v-else-if="nextError" class="course-next-state"><text class="course-next__label">{{ auditCopy.nextCourse }}</text><text>—</text></view>
          <view v-else-if="nextOverview" class="course-next-state"><text>{{ auditCopy.allCoursesDone }}</text><text class="course-next__reward">{{ fmt(auditCopy.earned, { n: formatAmount(nextOverview.earnedNex) }) }}</text></view>
          <NxButton class="course-result__back" variant="text" :label="completionCopy.backToCenter" @click="backToCourses" />
        </view>
      </view>
      <view v-else-if="displayCourse" class="course-lesson">
        <text class="block" style="font-size: var(--ui-type-page-title); line-height: var(--ui-type-page-title-lh); font-weight: 600">{{ displayCourse.title }}</text>
        <view class="course-lesson__meta"><text>{{ courseDurationText(displayCourse.duration, t.learning.durationMinutes) }} · {{ t.privacy.version }} {{ displayCourse.version }}</text><text class="course-lesson__reward">{{ completionCopy.reward }} {{ formatAmount(displayCourse.rewardNex) }} UVT</text></view>
        <view class="course-lesson__body"><text v-for="(paragraph, index) in displayCourse.body.split(/\n+/)" :key="index" class="course-lesson__paragraph">{{ paragraph }}</text></view>
        <!-- With the bottom bar on screen, why submitting waits sits in the bar above the button (03 §3.1 底部操作栏); only a
             failed result, which hides the bar, keeps these lines here. -->
        <text v-if="!courseTrayVisible && startState === 'pending' && !warmCourseRead" class="course-lesson__status" role="status" aria-live="polite">{{ t.learning.courseStartConfirming }}</text>
        <view v-else-if="!courseTrayVisible && startState === 'unconfirmed'" class="course-lesson__status-row">
          <text class="course-lesson__status" role="alert" aria-live="assertive">{{ startFailureText }}</text>
          <NxButton data-testid="learning-start-recovery" variant="text" size="small" :label="t.ui.retry" @click="recoverStart" />
        </view>

        <view v-for="(question, index) in displayCourse.questions" :key="question.questionId" style="margin-top: var(--v5-space-4)">
          <text>{{ question.question }}</text>
          <!-- 每题只能选一个答案(选第二个会把第一个取消),是单选不是多选。
               原先 role="button" + aria-pressed 被浏览器当成 toggle button,读屏按复选框朗读,
               而且没有题目级分组名 —— 用户既以为能多选,也听不出这几个选项属于哪道题。
               改用 radiogroup(组名 = 题干)+ radio + aria-checked。 -->
          <view role="radiogroup" :aria-label="question.question" :data-course-question-index="index">
            <view v-for="(option, optionIndex) in question.options" :key="option" :class="[interactionLocked ? '' : 'active:opacity-70', {'nx-frosted-button': answers[index] === optionIndex}]" style="margin-top: var(--v5-space-2)" role="radio" :tabindex="quizOptionTabIndex(answers[index], optionIndex, question.options.length, interactionLocked || loading)" :aria-label="option" :aria-checked="answers[index] === optionIndex ? 'true' : 'false'" :aria-disabled="interactionLocked ? 'true' : 'false'" @click="selectAnswer(index, optionIndex)" @keydown.up.prevent="moveAnswer(index, optionIndex, -1)" @keydown.down.prevent="moveAnswer(index, optionIndex, 1)">
              <view class="course-radio" :class="{selected: answers[index] === optionIndex}" aria-hidden="true" /><text>{{ option }}</text>
            </view>
          </view>
        </view>

        <!-- A submission whose result is unknown is read back by the page on its own (03 §3.5.2): a status, no query button. -->
        <text v-if="!courseTrayVisible && pendingAttempt" class="course-lesson__status" role="status">{{ pendingStatusText }}</text>
        <view v-if="displayResultDetails" data-testid="learning-result-details" class="course-quiz-result" role="status"><text class="course-quiz-result__title">{{ displayResultDetails.passed ? t.learning.resultPassed : t.learning.resultFailed }}</text><text class="course-quiz-result__score">{{ scoreLine }}</text><text class="course-quiz-result__meta">{{ attemptsLine }} · {{ rewardStatusLine }}</text>
          <NxButton v-if="!displayResultDetails.passed && !interactionLocked" class="course-quiz-result__retry" variant="primary" :label="retryQuizLabel" @click="restartQuiz" />
        </view>
      </view>
    </view>
    <template #pageFixed>
      <!-- 04 §4.0 tray: why submitting waits above the button. An unconfirmed course start retains its recovery action. -->
      <view v-if="courseTrayVisible && displayCourse" class="course-sticky nx-glass-bar">
        <view v-if="submitNote" class="course-tray-note-row">
          <text id="course-submit-note" class="nx-tray-note" role="status">{{ submitNote }}</text>
          <NxButton v-if="quizReceiptReadBlock === 'denied'" class="course-tray-support" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
        </view>
        <NxButton v-if="submitRecovery" class="course-tray-recovery" variant="secondary" size="large" :label="submitRecovery.label" :busy="submitRecovery.busy" :data-testid="submitRecovery.testid" @click="submitRecovery.run" />
        <NxButton class="course-submit" variant="primary" size="large" :disabled="!canSubmit" :aria-describedby="submitNote ? 'course-submit-note' : undefined" :label="displayCourse.questions.length ? t.learning.submitQuiz : t.learning.completeCourse" @click="finish" />
      </view>
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import GrowthProgress from "@/components/ui/growth-progress.vue";
import NxButton from "@/components/ui/nx-button.vue";
import EmptyState from "@/components/empty-state.vue";
import { useNow } from "@/composables/use-now";
import { useAuditUiCopy } from "@/i18n/audit-ui";
import { selectRecommendedCourse } from "@/lib/learning-recommendation";
import type { LearningOverview } from "@/api/learning-api";
import { formatAmount } from "@/lib/amount-display";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { onHide, onLoad, onShow } from "@dcloudio/uni-app";
import { hasVisiblePullRefresh, registerActivePageRefresh } from "@/lib/active-page-refresh";
import AppChassis from "@/components/app-chassis.vue";
import LiquidGlass from "@/components/liquid-glass.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import {
  currentPendingLearningAttempt,
  finishPendingLearningAttempt,
  pendingLearningAttempt,
  type LearningAttemptIdentity,
  type LearningPendingAttempt,
} from "@/api/learning-attempt-key";
import { learningApi } from "@/api/learning-runtime";
import { invalidateLearningContent, projectStartedLearningCourse, readLearningCourse, readLearningCourses } from "@/store/published-content";
import { passiveTabReadScope } from "@/lib/passive-tab-read";
import { apiClient, remoteApiEnabled, apiRuntimeConfig } from "@/api/runtime";
import { captureRuntimeRevision, subscribeRuntimeRevision } from "@/api/order-api";
import type { LearningCourse, LearningQuizReceiptStatus, LearningResult } from "@/api/learning-api";
import { ApiError } from "@/api/errors";
import { isReadAuthorizationDenial, isTransientReadFailure, readRateLimitDeadline } from "@/lib/remote-read-failure";
import { geoPolicyErrorKind, type GeoPolicyErrorKind } from "@/api/geo-policy-error";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { navTo, navBack, navReplace, takeNavigationQuery } from "@/lib/route";
import { courseDurationText } from "@/lib/course-duration";
import { preserveCourseSourceInH5, resolveCourseNavigation } from "./course-navigation";
import { fmt } from "@/i18n/format";
import { useT } from "@/i18n/use-t";
import { useLocaleStore } from "@/store/locale";
import { useApp } from "@/store/app";
import { bindPageVisibilityRefresh, createPageVisibilityRefresh } from "@/lib/page-visibility-refresh";
import { createLearningPageFenceReader, type LearningPageFence } from "./learning-page-fence";
import { createLearningCourseStartLoadCoalescer, loadPublishedCourseWithStart, type LearningCourseStartFailure } from "./learning-course-start";
import { initialQuizAnswers, quizOptionTabIndex, learningAttemptRecoveryAction, learningResultDetails, matchingCourseResult, matchingReceiptResult, validAnswersForCourse } from "./learning-result-details";
import { uiLocale, serverLanguage } from "@/i18n";

// 存 key 不存译文：译好的串快照进 ref 后不再跟随语言（见 courses.vue 同处注释）。
type CourseError = "" | "courseOffline" | "courseIdMissing" | "courseUnavailable" | "courseUpdated" | "submitUnconfirmed";
type CourseStartState = "idle" | "pending" | "confirmed" | "unconfirmed";

const t = useT();
const locale = useLocaleStore();
const app = useApp();
const courseId = ref("");
const courseBack = ref("/pages/learn/courses");
const courseSource = ref<string | null>(null);
const course = ref<LearningCourse | null>(null);
const coursePresentation = ref<LearningCourse | null>(null);
const warmCourseRead = ref(false);
const displayCourse = computed(() => course.value ?? coursePresentation.value);
const result = ref<LearningResult | null>(null);
const answeringAgain = ref(false);
// Keep the last acknowledged attempt count when a retake hides the old result.
// An older course readback must not retire a newer unresolved submission.
const confirmedAttempts = ref(0);
const answers = ref<number[]>([]);
const pendingAttempt = ref<LearningPendingAttempt | null>(null);
const pendingReceiptStatus = ref<LearningQuizReceiptStatus | null>(null);
const quizReceiptReadBlock = ref<"denied" | "non-retryable" | null>(null);
const quizReceiptDenial = ref<GeoPolicyErrorKind | "unknown" | null>(null);
const quizReceiptRetryAt = ref(0);
const startState = ref<CourseStartState>("idle");
const startFailure = ref<LearningCourseStartFailure>();
const loading = ref(true);
const error = ref<CourseError>("");
const courseRetryable = ref(false);
const courseDenial = ref<GeoPolicyErrorKind | "unknown" | null>(null);
let answersVersion = "";

const errorText = computed(() => {
  if (courseDenial.value === "unknown") return t.value.rewards.readDenied;
  if (courseDenial.value === "unavailable") return t.value.bankBinding.regionUnavailable;
  if (courseDenial.value) return t.value.geoPolicy[courseDenial.value];
  return error.value ? t.value.learning[error.value] : "";
});
const startFailureText = computed(() => startFailure.value?.reason === "network"
  ? t.value.learning.courseStartNetwork : t.value.learning.courseStartUnconfirmed);
const confirmingQuizResult = computed(() => pendingAttempt.value !== null
  && quizReceiptReadBlock.value !== "denied"
  && (pendingReceiptStatus.value === "PENDING" || pendingReceiptStatus.value === "UNKNOWN"));
const quizReceiptDeniedText = computed(() => !quizReceiptDenial.value ? ""
  : quizReceiptDenial.value === "unknown" ? t.value.rewards.readDeniedShort : t.value.geoPolicyShort[quizReceiptDenial.value]);
const allAnswered = computed(() => !!course.value
  && validAnswersForCourse(course.value, answers.value));
const resultDetails = computed(() => answeringAgain.value && !result.value ? null : learningResultDetails(course.value, result.value));
const displayResultDetails = computed(() => confirmingQuizResult.value || (answeringAgain.value && !result.value)
  ? null : resultDetails.value ?? learningResultDetails(displayCourse.value, null));
const displayCompleted = computed(() => !confirmingQuizResult.value && (!!displayCourse.value?.completed || serverCompleted.value));
const serverCompleted = computed(() => !!course.value?.completed || !!result.value?.completed);
const pendingAnswersValid = computed(() => !!course.value
  && !!pendingAttempt.value
  && validAnswersForCourse(course.value, pendingAttempt.value.answers));
const startConfirmed = computed(() => startState.value === "confirmed");
const courseActionsReady = computed(() => course.value !== null && !courseDenial.value && startConfirmed.value);
const interactionLocked = computed(() => !courseActionsReady.value || !!pendingAttempt.value);
// 失败结果允许重新作答；已通过的服务端结果才禁止重复提交。
const canSubmit = computed(() => !!course.value
  && !loading.value
  && courseActionsReady.value
  && !serverCompleted.value
  && (!course.value.questions.length || (pendingAttempt.value
    ? pendingAnswersValid.value && ["ABSENT", "FAILED"].includes(String(pendingReceiptStatus.value))
    : allAnswered.value)));
const language = computed(() => serverLanguage(locale.code));
const courseRetryNotBefore = () => apiClient.readCooldownUntil?.(
  `/api/content/learning/courses/${encodeURIComponent(courseId.value)}?language=${encodeURIComponent(language.value)}`,
) ?? 0;
const courseClock = useNow();
const courseCooling = computed(() => { void courseClock.value; return Date.now() < courseRetryNotBefore(); });
const nextRetryNotBefore = () => apiClient.readCooldownUntil?.(
  `/api/content/learning/courses?language=${encodeURIComponent(language.value)}`,
) ?? 0;
const versionLine = computed(() => displayCourse.value
  ? fmt(t.value.learning.courseVersionMeta, { version: displayCourse.value.version, nex: formatAmount(displayCourse.value.rewardNex) })
  : "");
const scoreLine = computed(() => displayResultDetails.value
  ? fmt(t.value.learning.resultScore, { score: displayResultDetails.value.score })
  : "");
const attemptsLine = computed(() => displayResultDetails.value
  ? fmt(t.value.learning.resultAttempts, { attempts: displayResultDetails.value.attempts })
  : "");
const rewardStatusLine = computed(() => {
  const details = displayResultDetails.value;
  if (!details) return "";
  if (details.rewardGranted) return fmt(t.value.learning.rewardGranted, { nex: formatAmount(details.rewardNex) });
  return Number(details.rewardNex) > 0 ? t.value.learning.rewardNotGranted : t.value.learning.rewardNone;
});
const pendingStatusText = computed(() => quizReceiptReadBlock.value === "denied"
  ? (quizReceiptDeniedText.value || t.value.rewards.readDeniedShort)
  : confirmingQuizResult.value
    ? t.value.learning.resultConfirming
    : t.value.learning.pendingSubmission);
const courseTrayVisible = computed(() => !!displayCourse.value && !displayCompleted.value && !error.value
  && (!displayResultDetails.value || displayResultDetails.value.passed || !!pendingAttempt.value));
// One line in the tray, the first that holds, in the order canSubmit checks them: the start record, a submission whose
// result is being confirmed (「正在确认结果」 until the read-back settles it) or kept for resubmitting, unanswered questions.
const submitNote = computed(() => {
  if (!displayCourse.value) return "";
  if (startState.value === "pending" && !warmCourseRead.value) return t.value.learning.courseStartConfirming;
  if (startState.value === "unconfirmed") return startFailureText.value;
  if (pendingAttempt.value) return pendingStatusText.value;
  if (displayCourse.value.questions.length && !allAnswered.value && !displayCompleted.value) return t.value.learning.answerAllFirst;
  return "";
});
const submitRecovery = computed(() => {
  if (startState.value === "unconfirmed") return { label: t.value.ui.retry, busy: loading.value, testid: "learning-start-recovery", run: recoverStart };
  return null;
});

let accountEpoch = 0;
let generation = 0;
let mounted = false;
let coursePresentationScope = "";
const fenceReader = createLearningPageFenceReader(
  () => String(app.accountKey),
  () => accountEpoch,
  captureRuntimeRevision,
  () => generation,
  () => mounted,
  () => courseId.value,
);

function fence(): LearningPageFence { return fenceReader.capture(); }
function current(scope: LearningPageFence): boolean { return fenceReader.isCurrent(scope); }
function onKeyboardActivate(event: KeyboardEvent, action: () => void) { if (!event.repeat) action(); }
function backToCourses() {
  try {
    const routes = getCurrentPages().map(page => page.route?.replace(/^\//, ""));
    let center = routes.length - 2;
    while (center >= 0 && routes[center] === "pages/learn/course") center--;
    if (routes[routes.length - 1] === "pages/learn/course" && center >= 0 && routes[center] === "pages/learn/courses") {
      uni.navigateBack({ delta: routes.length - 1 - center, fail: () => { void navReplace("/pages/learn/courses"); } });
      return;
    }
  } catch { /* An unreadable stack keeps the declared learning-center target. */ }
  void navReplace("/pages/learn/courses");
}
function attemptIdentity(expectedCourse: LearningCourse): LearningAttemptIdentity | null {
  const accountKey = String(app.accountKey).trim();
  if (!accountKey) return null;
  return { accountKey, courseId: expectedCourse.id, version: expectedCourse.version };
}
function selectAnswer(questionIndex: number, optionIndex: number) {
  if (loading.value || interactionLocked.value) return;
  const question = course.value?.questions[questionIndex];
  if (!question || !Number.isSafeInteger(optionIndex) || optionIndex < 0 || optionIndex >= question.options.length) return;
  answers.value[questionIndex] = optionIndex;
}
const retryQuizLabel = computed(() => ({zh:'重新作答',en:'Try quiz again',vi:'Làm lại bài kiểm tra',id:'Ulangi kuis',ms:'Cuba kuiz lagi',fil:'Sagutin ulit ang quiz',ru:'Пройти тест снова',kk:'Тестті қайта тапсыру',uz:'Testni qayta topshirish'}[uiLocale(locale.code)]));
function restartQuiz() {
  if (!course.value || interactionLocked.value || loading.value || serverCompleted.value) return;
  answers.value = initialQuizAnswers(course.value);
  result.value = null;
  answeringAgain.value = true;
  const scope = fence();
  void nextTick(() => {
    if (!current(scope) || typeof document === 'undefined') return;
    const first = document.querySelector<HTMLElement>('[data-course-question-index="0"] [role="radio"]');
    first?.scrollIntoView({behavior:'smooth', block:'center'});
    first?.focus({preventScroll:true});
  });
}
/** 上下方向键移一格并选上,焦点跟到新选中项(与 theme-row.vue 的左右键同形)。 */
function moveAnswer(questionIndex: number, optionIndex: number, delta: number) {
  const options = course.value?.questions[questionIndex]?.options ?? [];
  if (options.length === 0) return;
  const next = (optionIndex + delta + options.length) % options.length;
  selectAnswer(questionIndex, next);
  void nextTick(() => {
    if (typeof document === "undefined") return;
    document.querySelector<HTMLElement>(`[data-course-question-index="${questionIndex}"] [role="radio"][aria-checked="true"]`)?.focus();
  });
}
function isCourseVersionConflict(cause: unknown): boolean {
  return cause instanceof ApiError && cause.message === "LEARNING_COURSE_VERSION_CONFLICT";
}
function clearQuizReceiptState() {
  pendingAttempt.value = null;
  pendingReceiptStatus.value = null;
  quizReceiptReadBlock.value = null;
  quizReceiptDenial.value = null;
  quizReceiptRetryAt.value = 0;
}

function retireAttempt(identity: LearningAttemptIdentity | null, attemptKey: string) {
  if (identity) finishPendingLearningAttempt(identity, attemptKey);
  clearQuizReceiptState();
}

function restorePendingAttempt(expectedCourse: LearningCourse) {
  const identity = attemptIdentity(expectedCourse);
  if (!identity || pendingAttempt.value) return;
  const pending = currentPendingLearningAttempt(identity);
  if (!pending) return;
  pendingAttempt.value = pending;
  pendingReceiptStatus.value = "UNKNOWN";
  if (validAnswersForCourse(expectedCourse, pending.answers)) answers.value = [...pending.answers!];
}

async function readPendingQuizReceipt(recheckBlocked = false) {
  const expectedCourse = course.value;
  const pending = pendingAttempt.value;
  const awaitingReceipt = confirmingQuizResult.value || (recheckBlocked && quizReceiptReadBlock.value === "denied");
  if (!expectedCourse || !pending || !awaitingReceipt || courseDenial.value
    || (quizReceiptReadBlock.value && !recheckBlocked) || Date.now() < quizReceiptRetryAt.value
    || !foregroundReadAllowed() || !protectedReadReady(app.accountKey)) return;
  const scope = fence();
  const identity = attemptIdentity(expectedCourse);
  const stillCurrent = () => current(scope) && pendingAttempt.value?.key === pending.key;
  try {
    const receipt = await learningApi.quizReceipt(expectedCourse.id, expectedCourse.version, pending.key);
    if (!stillCurrent()) return;
    quizReceiptRetryAt.value = 0;
    quizReceiptDenial.value = null;
    pendingReceiptStatus.value = receipt.status;
    const action = learningAttemptRecoveryAction(pending, receipt.status);
    if (action === "RESTORE") {
      const recovered = matchingReceiptResult(expectedCourse, receipt);
      if (!recovered || !acceptResult(scope, expectedCourse, identity, pending.key, recovered)) {
        quizReceiptReadBlock.value = "non-retryable";
        pendingReceiptStatus.value = "UNKNOWN";
      }
      return;
    }
    quizReceiptReadBlock.value = null;
    if (action === "RETIRE" || (action === "REPLAY" && !validAnswersForCourse(expectedCourse, pending.answers))) {
      retireAttempt(identity, pending.key);
    }
  } catch (cause) {
    if (!stillCurrent()) return;
    if (isCourseVersionConflict(cause)) {
      retireAttempt(identity, pending.key);
      error.value = "courseUpdated";
      return;
    }
    if (isReadAuthorizationDenial(cause)) {
      quizReceiptReadBlock.value = "denied";
      quizReceiptDenial.value = geoPolicyErrorKind(cause) ?? "unknown";
    } else if (quizReceiptReadBlock.value !== "denied") {
      quizReceiptReadBlock.value = isTransientReadFailure(cause) ? null : "non-retryable";
    }
    quizReceiptRetryAt.value = readRateLimitDeadline(cause);
    pendingReceiptStatus.value = "UNKNOWN";
  }
}

let courseEnvironmentInvalidated = false;
watch(() => apiRuntimeConfig?.environment, () => { courseEnvironmentInvalidated = true; generation += 1; coursePresentation.value = null; resetLoadCoalescer(); resetCourseState(); error.value = 'courseUnavailable'; }, { flush: 'sync' });
async function performLoad(allowStart: boolean, recoverDenied = false) {
  if (courseEnvironmentInvalidated || (remoteApiEnabled && !protectedReadReady(app.accountKey))
    || (courseDenial.value && !recoverDenied) || Date.now() < courseRetryNotBefore()) return;
  if (coursePresentationScope !== passiveTabReadScope(false)) coursePresentation.value = null;
  generation += 1;
  const scope = fence();
  const requestedCourseId = courseId.value;
  warmCourseRead.value = coursePresentation.value !== null;
  loading.value = true;
  if (!requestedCourseId.trim() || !remoteApiEnabled) {
    if (!current(scope)) return;
    loading.value = false;
    error.value = requestedCourseId.trim() ? "courseOffline" : "courseIdMissing";
    return;
  }
  function publish(published: LearningCourse, start: CourseStartState, failure?: LearningCourseStartFailure) {
    if (!current(scope)) return;
    if (failure?.kind === "auth" || failure?.status === 401 || failure?.status === 403 || failure?.code === 401 || failure?.code === 403) {
      courseDenial.value = "unknown";
      course.value = null;
      coursePresentation.value = null;
      courseRetryable.value = false;
      error.value = "courseUnavailable";
      return;
    }
    const version = `${published.id}:${published.version}`;
    if (version !== answersVersion) {
      answersVersion = version;
      result.value = null;
      answeringAgain.value = false;
      clearQuizReceiptState();
      confirmedAttempts.value = published.attempts;
      answers.value = initialQuizAnswers(published);
    } else confirmedAttempts.value = Math.max(confirmedAttempts.value, published.attempts);
    course.value = published;
    coursePresentation.value = published;
    coursePresentationScope = passiveTabReadScope(false);
    courseRetryable.value = false;
    courseDenial.value = null;
    error.value = "";
    startState.value = start;
    startFailure.value = failure;
  }
  try {
    const published = await readLearningCourse(requestedCourseId, language.value, !allowStart);
    if (!current(scope)) return;
    if (published.id !== requestedCourseId) throw new Error("LEARNING_COURSE_SCOPE_MISMATCH");
    if (published.completed || published.progress > 0 || !allowStart) {
      publish(published, published.completed || published.progress > 0 ? "confirmed" : "unconfirmed");
    } else {
      await loadPublishedCourseWithStart({
        courseId: requestedCourseId,
        language: language.value,
        read: () => Promise.resolve(published),
        start: (...args) => learningApi.start(...args).then(started => {
          if (current(scope) && started.id === args[0] && started.version === args[2]) projectStartedLearningCourse(started, args[1]);
          return started;
        }),
        isCurrent: () => current(scope),
        publish,
      });
    }
    if (current(scope) && startConfirmed.value && course.value) {
      restorePendingAttempt(course.value);
      if (quizReceiptReadBlock.value) await readPendingQuizReceipt(true);
    }
  } catch (cause) {
    if (!current(scope)) return;
    if (isReadAuthorizationDenial(cause)) courseDenial.value = geoPolicyErrorKind(cause) ?? "unknown";
    courseRetryable.value = !courseDenial.value && isTransientReadFailure(cause);
    if (!courseRetryable.value || !coursePresentation.value) {
      course.value = null;
      coursePresentation.value = null;
      error.value = cause instanceof ApiError && cause.kind === "network" ? "courseOffline" : "courseUnavailable";
    }
  } finally {
    if (current(scope)) loading.value = false;
  }
}

let startLoad = createLearningCourseStartLoadCoalescer(() => performLoad(true));
let displayLoad = createLearningCourseStartLoadCoalescer(() => performLoad(false, true));
function load(): Promise<void> { return startLoad(); }
function resetLoadCoalescer() {
  startLoad = createLearningCourseStartLoadCoalescer(() => performLoad(true));
  displayLoad = createLearningCourseStartLoadCoalescer(() => performLoad(false, true));
}
function retryCourse() { return displayLoad(); }

function recoverStart() {
  if (!mounted || loading.value || startState.value !== "unconfirmed" || !displayCourse.value) return;
  invalidateLearningContent();
  return load();
}

// 回读服务端课程快照。completed、lastScore、attempts、rewardGranted 都是当前
// API 契约中的权威字段；不再把刷新后的结果降级成笼统的“已完成”。
async function recoverAuthoritative(scope: LearningPageFence, expectedCourse: LearningCourse): Promise<boolean> {
  const fresh = await learningApi.course(expectedCourse.id, language.value);
  if (!current(scope)) return false;
  course.value = fresh;
  const recovered = fresh.completed || fresh.attempts > Math.max(expectedCourse.attempts, confirmedAttempts.value);
  if (recovered) {
    confirmedAttempts.value = fresh.attempts;
    answeringAgain.value = false;
  }
  return recovered;
}

function acceptResult(
  scope: LearningPageFence,
  expectedCourse: LearningCourse,
  identity: LearningAttemptIdentity | null,
  attemptKey: string,
  submitted: LearningResult,
): boolean {
  if (!current(scope)) return false;
  const accepted = matchingCourseResult(expectedCourse, submitted);
  if (!accepted) return false;
  result.value = accepted;
  coursePresentation.value = { ...expectedCourse, completed: accepted.completed,
    progress: accepted.completed ? 100 : expectedCourse.progress, lastScore: accepted.score,
    attempts: accepted.attempts, rewardGranted: accepted.rewardGranted };
  confirmedAttempts.value = Math.max(confirmedAttempts.value, accepted.attempts);
  retireAttempt(identity, attemptKey);
  return true;
}

async function finish() {
  if (!course.value || loading.value || !startConfirmed.value || !canSubmit.value) return;
  const scope = fence();
  const submittedCourse = course.value;
  let submittedAnswers = [...answers.value];
  const identity = attemptIdentity(submittedCourse);
  let attemptKey = `learning-quiz:${submittedCourse.id}:${submittedCourse.version}:${Date.now().toString(36)}`;
  if (submittedCourse.questions.length && identity) {
    const pending = pendingAttempt.value ?? pendingLearningAttempt(identity, submittedAnswers);
    if (!pending.answers) {
      pendingReceiptStatus.value = "UNKNOWN";
      return;
    }
    pendingAttempt.value = pending;
    pendingReceiptStatus.value = "PENDING";
    attemptKey = pending.key;
    submittedAnswers = [...pending.answers];
  }
  loading.value = true;
  error.value = "";
  try {
    const submitted = submittedCourse.questions.length
      ? await learningApi.submitQuiz(submittedCourse.id, submittedCourse.version, submittedAnswers, attemptKey).finally(invalidateLearningContent)
      : await learningApi.complete(submittedCourse.id, submittedCourse.version).finally(invalidateLearningContent);
    if (!acceptResult(scope, submittedCourse, identity, attemptKey, submitted)) throw new Error("LEARNING_RESULT_SCOPE_MISMATCH");
  } catch (cause) {
    if (!current(scope)) return;
    if (isCourseVersionConflict(cause)) {
      retireAttempt(identity, attemptKey);
      error.value = "courseUpdated";
      return;
    }
    if (submittedCourse.questions.length) {
      pendingReceiptStatus.value = "UNKNOWN";
      return;
    }
    try {
      if (await recoverAuthoritative(scope, submittedCourse)) return;
    } catch { /* An unavailable readback still leaves the submission unconfirmed. */ }
    if (current(scope)) error.value = "submitUnconfirmed";
  } finally {
    if (current(scope)) loading.value = false;
  }
}

function resetCourseState() {
  course.value = null;
  courseRetryable.value = false;
  courseDenial.value = null;
  answersVersion = "";
  result.value = null;
  answeringAgain.value = false;
  confirmedAttempts.value = 0;
  answers.value = [];
  clearQuizReceiptState();
  startState.value = "idle";
  startFailure.value = undefined;
  error.value = "";
}
function refreshForScopeChange() {
  coursePresentation.value = null;
  accountEpoch += 1;
  generation += 1;
  resetLoadCoalescer();
  resetCourseState();
  if (mounted) void load();
}
onLoad((options) => {
  const { id: nextCourseId, source, back } = resolveCourseNavigation(options, takeNavigationQuery("/pages/learn/course"));
  courseBack.value = back;
  courseSource.value = source;
  if (courseId.value === nextCourseId) return;
  coursePresentation.value = null;
  courseId.value = nextCourseId;
  generation += 1;
  resetLoadCoalescer();
  resetCourseState();
  if (mounted) void load();
});
const courseVisibility = createPageVisibilityRefresh(reason => {
  if (reason === "initial") void load();
  else void displayLoad();
});
let releaseActiveRefresh = () => {};
bindPageVisibilityRefresh(courseVisibility, {
  mounted: (callback) => onMounted(() => { mounted = true; callback(); }),
  shown: (callback) => onShow(() => {
    mounted = true;
    releaseActiveRefresh();
    releaseActiveRefresh = registerActivePageRefresh(async () => {
      if (courseRetryable.value) return;
      const receiptWasBlocked = quizReceiptReadBlock.value !== null;
      await displayLoad();
      if (!receiptWasBlocked) await quizReceiptRecovery.retry();
    });
    preserveCourseSourceInH5(courseId.value, courseSource.value);
    callback();
  }),
  hidden: (callback) => onHide(() => {
    releaseActiveRefresh();
    mounted = false;
    generation += 1;
    resetLoadCoalescer();
    callback();
  }),
});
onUnmounted(() => { releaseActiveRefresh(); mounted = false; generation += 1; resetLoadCoalescer(); });
watch(() => String(app.accountKey), refreshForScopeChange, { flush: "sync" });
watch(() => app.accountBindingEpoch, refreshForScopeChange, { flush: "sync" });
watch(() => language.value, refreshForScopeChange, { flush: "sync" });
watch(foregroundReadAllowed, allowed => {
  if (!allowed || !mounted) return;
  if (courseDenial.value) void displayLoad();
  else if (quizReceiptReadBlock.value && !loading.value) void readPendingQuizReceipt(true);
});
const stopRuntimeRefresh = subscribeRuntimeRevision((_scope, reason) => {
  if (reason !== "authority") return;
  coursePresentation.value = null;
  accountEpoch += 1; generation += 1; resetLoadCoalescer(); resetCourseState();
  if (mounted) void load();
});
onUnmounted(stopRuntimeRefresh);

const auditCopy = useAuditUiCopy();
const nextOverview = ref<LearningOverview | null>(null);
const nextLoading = ref(false);
const nextError = ref(false);
const nextRetryable = ref(false);
const completionCopy = computed(() => ({
  zh: { quizPassed: "测验通过", progress: "已学完 {done}/{total} 课", credited: "+{n} UVT 已到账", questions: "{n} 道小测", reward: "奖励", startNext: "开始下一课", backToCenter: "返回教程中心", nextLoading: "正在读取下一课…", nextUnavailable: "下一课暂不可用，请重试。" },
  en: { quizPassed: "Quiz passed", progress: "{done}/{total} courses completed", credited: "+{n} UVT credited", questions: "{n} quiz questions", reward: "Reward", startNext: "Start next course", backToCenter: "Back to learning center", nextLoading: "Loading next course…", nextUnavailable: "The next course is unavailable. Please retry." },
  vi: { quizPassed: "Đã vượt qua bài kiểm tra", progress: "Đã học {done}/{total} bài", credited: "Đã nhận +{n} UVT", questions: "{n} câu hỏi", reward: "Thưởng", startNext: "Bắt đầu bài tiếp theo", backToCenter: "Về trung tâm học tập", nextLoading: "Đang tải bài tiếp theo…", nextUnavailable: "Chưa tải được bài tiếp theo. Vui lòng thử lại." },
  id: { quizPassed: "Lulus kuis", progress: "{done}/{total} kursus selesai", credited: "+{n} UVT masuk", questions: "{n} soal kuis", reward: "Hadiah", startNext: "Mulai kursus berikutnya", backToCenter: "Kembali ke pusat belajar", nextLoading: "Memuat kursus berikutnya…", nextUnavailable: "Kursus berikutnya tidak tersedia. Coba lagi." },
  ms: { quizPassed: "Lulus kuiz", progress: "{done}/{total} kursus selesai", credited: "+{n} UVT dikreditkan", questions: "{n} soalan kuiz", reward: "Ganjaran", startNext: "Mula kursus seterusnya", backToCenter: "Ke pusat pembelajaran", nextLoading: "Memuatkan kursus seterusnya…", nextUnavailable: "Kursus seterusnya tidak tersedia. Sila cuba lagi." },
  fil: { quizPassed: "Pumasa sa quiz", progress: "{done}/{total} kurso ang natapos", credited: "+{n} UVT naidagdag", questions: "{n} tanong sa quiz", reward: "Reward", startNext: "Simulan ang susunod na kurso", backToCenter: "Bumalik sa sentro ng pag-aaral", nextLoading: "Nilo-load ang susunod na kurso…", nextUnavailable: "Hindi available ang susunod na kurso. Subukan ulit." },
  ru: { quizPassed: "Тест пройден", progress: "Пройдено курсов: {done}/{total}", credited: "+{n} UVT зачислено", questions: "Вопросов: {n}", reward: "Награда", startNext: "Следующий курс", backToCenter: "К обучению", nextLoading: "Загружаем следующий курс…", nextUnavailable: "Следующий курс недоступен. Повторите попытку." },
  kk: { quizPassed: "Тесттен өттіңіз", progress: "Аяқталған курс: {done}/{total}", credited: "+{n} UVT түсті", questions: "{n} тест сұрағы", reward: "Сыйақы", startNext: "Келесі курсты бастау", backToCenter: "Оқу орталығына оралу", nextLoading: "Келесі курс жүктелуде…", nextUnavailable: "Келесі курс қолжетімсіз. Қайталап көріңіз." },
  uz: { quizPassed: "Testdan oʻtdingiz", progress: "{done}/{total} kurs tugatildi", credited: "+{n} UVT tushdi", questions: "{n} ta test savoli", reward: "Mukofot", startNext: "Keyingi kursni boshlash", backToCenter: "Oʻquv markaziga qaytish", nextLoading: "Keyingi kurs yuklanmoqda…", nextUnavailable: "Keyingi kursni yuklab boʻlmadi. Qayta urining." },
}[uiLocale(locale.code)]));
const completionSummary = computed(() => {
  const progress = nextOverview.value ? fmt(completionCopy.value.progress, { done: nextOverview.value.completedCourses, total: nextOverview.value.totalCourses }) : "";
  return [displayCourse.value?.questions.length ? scoreLine.value : "", progress].filter(Boolean).join(" · ") || t.value.learning.resultPassed;
});
const completionReward = computed(() => displayResultDetails.value?.rewardGranted
  ? fmt(completionCopy.value.credited, { n: formatAmount(displayResultDetails.value.rewardNex) })
  : rewardStatusLine.value);
const recommendedNext = computed(() => selectRecommendedCourse((nextOverview.value?.courses ?? []).filter(item => item.id !== courseId.value)));
const nextCourseMeta = computed(() => {
  const next = recommendedNext.value;
  if (!next) return "";
  const duration = courseDurationText(next.duration, t.value.learning.durationMinutes);
  return next.questions.length ? duration + " · " + fmt(completionCopy.value.questions, { n: next.questions.length }) : duration;
});
function openNextCourse() {
  const next = recommendedNext.value;
  if (next) navTo(`/pages/learn/course?id=${encodeURIComponent(next.id)}`);
}
let nextRequest = 0;
function resetNextCourses(keepPresentation = false) {
  nextRequest++;
  if (!keepPresentation) { nextOverview.value = null; nextError.value = false; nextRetryable.value = false; }
  nextLoading.value = false;
}
async function loadNextCourses(force = false) {
  if (!serverCompleted.value || !remoteApiEnabled || !mounted || Date.now() < nextRetryNotBefore()) return;
  resetNextCourses(true);
  const request = nextRequest;
  const scope = fence();
  nextLoading.value = true;
  try {
    const next = await readLearningCourses(language.value, force);
    if (request === nextRequest && current(scope) && serverCompleted.value) {
      nextOverview.value = next;
      nextError.value = false;
      nextRetryable.value = false;
    }
  } catch (cause) {
    if (request === nextRequest && current(scope)) {
      nextRetryable.value = isTransientReadFailure(cause);
      if (!nextRetryable.value) nextOverview.value = null;
      nextError.value = true;
    }
  } finally {
    if (request === nextRequest && current(scope)) nextLoading.value = false;
  }
}

watch(() => [serverCompleted.value, courseId.value, app.accountKey, app.accountBindingEpoch, language.value] as const, () => { void loadNextCourses(); });
watch(() => [courseId.value, app.accountKey, app.accountBindingEpoch, language.value] as const, () => resetNextCourses(), { flush: "sync" });
watch(() => displayCourse.value, value => { if (!value) resetNextCourses(); }, { flush: "sync" });
onHide(() => resetNextCourses(true));
onUnmounted(resetNextCourses);
useAutoRecovery({ failed: () => courseRetryable.value && !loading.value, retry: retryCourse, retryNotBefore: courseRetryNotBefore });
const quizReceiptRecovery = useAutoRecovery({
  failed: () => confirmingQuizResult.value && !!course.value && !loading.value && !courseDenial.value && !quizReceiptReadBlock.value,
  retry: readPendingQuizReceipt,
  retryNotBefore: () => quizReceiptRetryAt.value,
  repeatMs: 30_000,
  repeatWhile: () => !hasVisiblePullRefresh(),
  quiet: true,
  pullManagedByPage: true,
});
useAutoRecovery({ failed: () => remoteApiEnabled && serverCompleted.value && nextRetryable.value && !nextLoading.value,
  retry: () => loadNextCourses(true), retryNotBefore: nextRetryNotBefore });
</script>

<style scoped>
.course-submit.nx-button--disabled { opacity: 1; }
.learning-course { --learning-reward: var(--v5-nex); padding-bottom: var(--v5-space-6); color: var(--v5-ink); font-family: var(--font-v5); }
.learning-course :deep(.spv--design) { grid-template-columns: 56px minmax(0, 1fr) 56px; margin: 0; }
.course-state, .course-lesson { padding: var(--v5-space-5) 16px 0; }
.course-state__support { margin-top: 8px; }
.course-result-header { display: grid; grid-template-columns: 56px minmax(0, 1fr) 56px; align-items: center; box-sizing: border-box; min-height: 56px; padding: 0 6px; }
.course-result-header__close { position: relative; display: grid; place-items: center; width: 44px; height: 44px; margin-left: 6px; border-radius: 50%; color: var(--v5-ink-2); cursor: pointer; }
.course-result-header__close > svg, .course-result-header__close > .nx-native-svg { position: relative; z-index: 1; }
.course-result-header__close:active { opacity: .7; }
.course-result-header__close:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; }
/* The page's own title opens nothing else, so a long course name wraps in full; the header grows past 56px only if it needs a third line. */
.course-result-header__title { text-align: center; white-space: normal; overflow-wrap: break-word; font-size: 18px; font-weight: 600; line-height: 24px; }
.course-result { display: flex; flex-direction: column; align-items: center; padding: 56px 24px 0; text-align: center; }
.course-result__badge { display: grid; place-items: center; flex: none; width: 84px; height: 84px; border-radius: 50%; color: var(--v5-on-brand); background: linear-gradient(160deg, var(--ui-lime-pale), var(--v5-brand)); box-shadow: 0 0 0 10px color-mix(in srgb, var(--v5-brand) 10%, transparent), 0 0 0 22px color-mix(in srgb, var(--v5-brand) 5%, transparent), 0 14px 40px color-mix(in srgb, var(--v5-brand) 35%, transparent); }
.course-result__title { display: block; margin-top: 18px; font-size: var(--ui-type-display-title); font-weight: var(--ui-type-display-title-weight); line-height: var(--ui-type-display-title-lh); overflow-wrap: break-word; }
.course-result__summary { display: block; margin-top: 6px; font-size: var(--ui-type-description); line-height: var(--ui-type-description-lh); color: var(--v5-ink-3); font-variant-numeric: tabular-nums; text-wrap: pretty; }
.course-result__reward { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-height: 32px; margin-top: var(--v5-space-4); padding: var(--v5-space-1) 14px; border-radius: var(--v5-radius-full); background: color-mix(in srgb, var(--learning-reward) 16%, transparent); color: var(--learning-reward); font-size: 14px; font-weight: 500; line-height: 24px; font-variant-numeric: tabular-nums; }
.course-result__reward--pending { background: var(--v5-surface); color: var(--v5-ink-3); }
.course-next-section { padding: var(--v5-space-10) var(--v5-space-4) 0; }
.course-next { --nx-tint: var(--v5-brand); --nx-tint-edge-light: var(--ui-tint-edge-brand); position: relative; overflow: hidden; padding: 18px; border: 1px solid var(--v5-border); border-radius: var(--ui-radius-surface); }
.course-next__label { display: block; font-size: var(--ui-type-note); font-weight: 500; line-height: var(--ui-type-note-lh); color: var(--v5-brand); }
.course-next__title { display: block; margin-top: 6px; font-size: 18px; font-weight: 600; line-height: 24px; overflow-wrap: break-word; }
.course-next__meta { margin-top: 6px; font-size: var(--ui-type-note); line-height: var(--ui-type-note-lh); color: var(--v5-ink-3); overflow-wrap: break-word; }
.course-next__reward { color: var(--learning-reward); font-variant-numeric: tabular-nums; }
.learning-course .course-next__cta { display: flex; box-sizing: border-box; width: 100%; min-height: 48px; margin-top: var(--v5-space-4); padding: 0; font-size: var(--ui-type-button); font-weight: 600; }
.course-quiz-result { display:flex;flex-direction:column;gap:var(--v5-space-2);margin-top:var(--v5-space-5);padding-top:20px;border-top:1px solid var(--v5-border); }
.course-quiz-result__title { font:600 18px/25px var(--font-v5);color:var(--v5-ink); }
.course-quiz-result__score { font:500 28px/36px var(--font-metric);font-variant-numeric:tabular-nums; }
.course-quiz-result__meta { font:400 var(--ui-type-list-subtitle)/20px var(--font-v5);color:var(--v5-ink-2); }
.course-quiz-result__retry { width:100%;margin-top:var(--v5-space-2); }
.course-next-state { display: flex; flex-direction: column; align-items: center; gap: var(--v5-space-2); padding: 18px; text-align: center; font-size: var(--ui-type-description); line-height: var(--ui-type-description-lh); color: var(--v5-ink-3); }
.learning-course .course-result__back { display: flex; box-sizing: border-box; width: 100%; margin-top: var(--v5-space-3); }
.course-next-state.nx-inline-recovery { display: grid; align-items: center; gap: var(--v5-space-3); text-align: start; }
[role="radio"] { display: flex; align-items: center; gap: var(--v5-space-3); min-height: 48px; padding: var(--v5-space-3); border: 1px solid var(--v5-border); border-radius: 14px; font: 400 14px/1.5 var(--font-v5); }
[role="radio"][aria-checked="true"] { border-color: var(--v5-brand); background: color-mix(in srgb,var(--v5-brand) 6%,transparent); }
.course-radio { width: 18px; height: 18px; border: 1px solid var(--v5-ink-3); border-radius: 50%; flex: none; }
.course-radio.selected { border: 5px solid var(--v5-brand); }
.course-read-progress { height: 4px; background: var(--v5-surface-3); margin-top:var(--v5-space-4);border-radius:4px;overflow:hidden; }.course-read-progress > view { height:100%;background:var(--v5-brand); }
/* Lesson text is running copy: long-form role (14px floor on small screens). */
.learning-course .course-lesson { font-size: var(--ui-type-long-form); line-height: var(--ui-type-long-form-lh); }
.learning-course { padding-bottom: calc(112px + env(safe-area-inset-bottom)); }.course-read-progress { margin: 0 16px; height: 3px; }
.course-lesson { padding: var(--v5-space-6) 20px 0; }.course-lesson > text:first-child { font: 600 24px/32px var(--font-v5) !important; }
.course-lesson__meta { display:flex; align-items:center; flex-wrap:wrap; gap:var(--v5-space-2); margin-top:10px; font:400 12px/16px var(--font-v5); color:var(--v5-ink-3); }
.course-lesson__reward { padding: var(--v5-space-1) 8px; border-radius: var(--v5-radius-full); color: var(--v5-nex); background: color-mix(in srgb,var(--v5-nex) 18%,transparent); }
.course-lesson__body { display:block; white-space:pre-line; margin-top:var(--v5-space-5); font:400 15px/24px var(--font-v5); color:var(--v5-ink-2); }
.course-sticky { position:absolute; z-index:36; display:flex; flex-wrap:wrap; }.course-sticky > * { flex:1; }
.course-sticky > .course-tray-note-row { flex:1 1 100%; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:4px 8px; }
.course-sticky > .course-tray-note-row > .nx-tray-note { flex:1 1 180px; }
.course-sticky > .course-tray-note-row > .course-tray-support { flex:0 0 auto; }
.course-sticky > .course-tray-recovery { flex:0 0 auto; }
/* A tray with its note line above the button is taller; the lesson keeps its last line clear of it (04 §4.0). */
.learning-course.learning-course--tray-note { padding-bottom: calc(168px + env(safe-area-inset-bottom)); }
/* Only when the tray is hidden (a failed result): the start or submission state stays under the lesson as a 辅助说明 line. */
.course-lesson__status { display:block; margin-top:var(--v5-space-2); color:var(--v5-ink-3); font:400 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.course-lesson__status-row { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:4px 8px; margin-top:var(--v5-space-2); }
.course-lesson__status-row > .course-lesson__status { flex:1 1 200px; margin-top:0; }
.course-lesson [role="radio"] { position:relative; padding:var(--v5-space-3); border-radius:14px; background:color-mix(in srgb,var(--v5-ink) 6%,transparent); }.course-lesson [role="radio"][aria-checked="true"] { --ui-button-fill:color-mix(in srgb,var(--v5-brand) 14%,transparent); color:var(--v5-brand); }

/* Approved growth board geometry and material. */
 .growth-course-chassis { width:100%; max-width:100vw; min-width:0; }
.learning-course, .course-lesson, .course-lesson__meta, .course-lesson__body { box-sizing:border-box; width:100%; max-width:100%; min-width:0; }
.learning-course { padding-top:0; overflow-wrap:break-word; }
.learning-course :deep(.spv), .learning-course :deep(.spv-titlewrap) { min-width:0; max-width:100%; }
.course-lesson__body, .course-lesson__body :deep(span) { white-space:pre-wrap; overflow-wrap:break-word; word-break:normal; }
.course-read-progress { width:calc(100% - 32px); max-width:calc(100% - 32px); box-sizing:border-box; }
.course-sticky { position:fixed; min-width:0; }
.course-sticky .course-submit { width:100%; min-width:0; }


.course-read-progress { margin-top:7px; }
.course-lesson__paragraph { display:block; }
.course-lesson__paragraph + .course-lesson__paragraph { margin-top:14px; }

</style>
