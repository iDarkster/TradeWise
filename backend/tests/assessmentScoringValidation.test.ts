import { describe, expect, it } from "vitest";
import {
  determineXpAwardAmount,
  scoreAttemptPure,
} from "../src/services/attemptScoring.service.js";
import {
  createQuestionShape,
  createQuizShape,
  saveAnswersShape,
} from "../src/validators/assessment.validator.js";
import { parseShape } from "../src/utils/validation.js";

describe("M3 Scoring Engine (attemptScoring.service)", () => {
  const questions = [
    { id: "q1", points: 2, correctOptionId: "o1" },
    { id: "q2", points: 3, correctOptionId: "o2" },
    { id: "q3", points: 5, correctOptionId: "o3" },
  ];

  it("awards full points when all answers are correct", () => {
    const res = scoreAttemptPure(
      questions,
      [
        { questionId: "q1", selectedOptionId: "o1" },
        { questionId: "q2", selectedOptionId: "o2" },
        { questionId: "q3", selectedOptionId: "o3" },
      ],
      70,
    );

    expect(res.totalPoints).toBe(10);
    expect(res.earnedPoints).toBe(10);
    expect(res.rawPercentage).toBe(100);
    expect(res.score).toBe(100);
    expect(res.passed).toBe(true);
  });

  it("scores wrong and unanswered questions as zero (no negative marking)", () => {
    const res = scoreAttemptPure(
      questions,
      [
        { questionId: "q1", selectedOptionId: "o1" }, // +2
        { questionId: "q2", selectedOptionId: "wrong" }, // 0
        // q3 unanswered -> 0
      ],
      50,
    );

    expect(res.totalPoints).toBe(10);
    expect(res.earnedPoints).toBe(2);
    expect(res.score).toBe(20);
    expect(res.passed).toBe(false);
  });

  it("evaluates pass threshold using UNROUNDED percentage", () => {
    // 2 / 3 = 66.6666...% -> rounds to 67, but unrounded < 67
    const threeQuestions = [
      { id: "q1", points: 1, correctOptionId: "o1" },
      { id: "q2", points: 1, correctOptionId: "o2" },
      { id: "q3", points: 1, correctOptionId: "o3" },
    ];

    const res = scoreAttemptPure(
      threeQuestions,
      [
        { questionId: "q1", selectedOptionId: "o1" },
        { questionId: "q2", selectedOptionId: "o2" },
      ],
      67,
    );

    expect(res.score).toBe(67);
    expect(res.rawPercentage).toBeLessThan(67);
    expect(res.passed).toBe(false);
  });

  it("passes when unrounded percentage equals passingScore exactly", () => {
    const res = scoreAttemptPure(
      questions,
      [{ questionId: "q3", selectedOptionId: "o3" }], // 5/10 = 50%
      50,
    );
    expect(res.score).toBe(50);
    expect(res.passed).toBe(true);
  });

  it("passes a zero-score attempt when passingScore is 0 and awards XP once", () => {
    const res = scoreAttemptPure(questions, [], 0);
    expect(res.earnedPoints).toBe(0);
    expect(res.score).toBe(0);
    expect(res.passed).toBe(true);

    expect(
      determineXpAwardAmount({
        passed: res.passed,
        xpReward: 50,
        alreadyAwardedForLesson: false,
      }),
    ).toBe(50);
  });

  it("determines XP eligibility strictly for first lesson pass", () => {
    expect(
      determineXpAwardAmount({
        passed: true,
        xpReward: 100,
        alreadyAwardedForLesson: false,
      }),
    ).toBe(100);

    expect(
      determineXpAwardAmount({
        passed: false,
        xpReward: 100,
        alreadyAwardedForLesson: false,
      }),
    ).toBe(0);

    expect(
      determineXpAwardAmount({
        passed: true,
        xpReward: 100,
        alreadyAwardedForLesson: true,
      }),
    ).toBe(0);

    expect(
      determineXpAwardAmount({
        passed: true,
        xpReward: 0,
        alreadyAwardedForLesson: false,
      }),
    ).toBe(0);
  });
});

describe("M3 Validation (assessment.validator)", () => {
  const validUuid = "11111111-1111-4111-8111-111111111111";

  it("accepts valid quiz creation payload", () => {
    const parsed = parseShape(createQuizShape, {
      lessonId: validUuid,
      title: "Candlestick Quiz",
      description: "Test your knowledge",
      timeLimitSeconds: 300,
      passingScore: 70,
      xpReward: 50,
    });
    expect(parsed.title).toBe("Candlestick Quiz");
    expect(parsed.xpReward).toBe(50);
  });

  it("accepts passingScore boundary values 0 and 100, and rejects negative or >100", () => {
    const zeroQuiz = parseShape(createQuizShape, {
      lessonId: validUuid,
      title: "Zero Threshold Quiz",
      timeLimitSeconds: 60,
      passingScore: 0,
    });
    expect(zeroQuiz.passingScore).toBe(0);

    const hundredQuiz = parseShape(createQuizShape, {
      lessonId: validUuid,
      title: "Perfect Score Quiz",
      timeLimitSeconds: 60,
      passingScore: 100,
    });
    expect(hundredQuiz.passingScore).toBe(100);

    expect(() =>
      parseShape(createQuizShape, {
        lessonId: validUuid,
        title: "Negative Passing",
        timeLimitSeconds: 60,
        passingScore: -1,
      }),
    ).toThrow();

    expect(() =>
      parseShape(createQuizShape, {
        lessonId: validUuid,
        title: "Bad Quiz",
        timeLimitSeconds: 2,
        passingScore: 101,
      }),
    ).toThrow();
  });

  it("requires exactly 4 options and exactly 1 correct option", () => {
    expect(() =>
      parseShape(createQuestionShape, {
        questionText: "What is a Doji?",
        points: 5,
        options: [
          { optionText: "A", isCorrect: true },
          { optionText: "B", isCorrect: false },
          { optionText: "C", isCorrect: false },
        ],
      }),
    ).toThrow();

    expect(() =>
      parseShape(createQuestionShape, {
        questionText: "What is a Doji?",
        points: 5,
        options: [
          { optionText: "A", isCorrect: true },
          { optionText: "B", isCorrect: true },
          { optionText: "C", isCorrect: false },
          { optionText: "D", isCorrect: false },
        ],
      }),
    ).toThrow();

    expect(() =>
      parseShape(createQuestionShape, {
        questionText: "What is a Doji?",
        points: 5,
        options: [
          { optionText: "A", isCorrect: false },
          { optionText: "B", isCorrect: false },
          { optionText: "C", isCorrect: false },
          { optionText: "D", isCorrect: false },
        ],
      }),
    ).toThrow();
  });

  it("rejects duplicate questionIds in saveAnswersShape", () => {
    const qId = "22222222-2222-4222-8222-222222222222";
    const oId = "33333333-3333-4333-8333-333333333333";
    expect(() =>
      parseShape(saveAnswersShape, {
        answers: [
          { questionId: qId, selectedOptionId: oId },
          { questionId: qId, selectedOptionId: oId },
        ],
      }),
    ).toThrow();
  });
});
