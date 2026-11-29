// Section A evaluation metrics (talent-group specific labels rendered in UI)
export interface SectionA {
  criterion1: number;
  criterion2: number;
  criterion3: number;
  criterion4: number;
  criterion5: number;
  criterion6: number;
}

// Section B evaluation metrics
export interface SectionB {
  criterion1: number;
  criterion2: number;
  criterion3: number;
  criterion4: number;
  criterion5: number;
}

// Section C evaluation metrics
export interface SectionC {
  criterion1: number;
  criterion2: number;
  criterion3: number;
  criterion4: number;
}

// Chapter evaluation for sequential progression
export interface ChapterEvaluation {
  chapterNumber: number;
  chapterName: string;
  evaluationId?: string;
  status: 'locked' | 'unlocked' | 'completed' | 'passed' | 'failed';
  evaluationScore?: number;
  completedDate?: Date;
  lessons: string[];
  methods: string[];
}

// Main evaluation interface
export interface Evaluation {
  id: string;
  traineeId: string;
  traineeName: string;
  date: Date;
  rating: number;
  notes: string;
  status: 'draft' | 'submitted' | 'confirmed' | 'finalized';
  performanceMetrics?: {
    skillDemonstration: number;
    rehearsalAttendance: number;
    eventParticipation: number;
    teamwork: number;
    leadership: number;
  };
  scholarshipPercentage?: number;
  talentUnit?: string;
  ratingPeriod?: string;
  scholarName?: string;
  // Evaluation sections
  sectionA?: Record<string, number>;
  sectionB?: Record<string, number>;
  sectionC?: Record<string, number>;
  // Assessment fields
  strengths?: string;
  improvements?: string;
  recommendForRenewal?: boolean;
  finalRecommendation?: 'accepted' | 'accepted_probation' | 'waitlisted' | 'not_qualified';
  ratedBy?: string;
  ratedDate?: string;
  adjectivalRating?: string;
  overallRating?: string;
  talentGroup?: string;
  semester?: string;
  academicYear?: string;
  // Chapter and evaluation type tracking
  evaluationType?: 'chapter' | 'trainee_final' | 'scholar_renewal' | 'final' | 'gateway';
  chapterNumber?: number;
  attemptNo?: number;
  attemptsUsed?: number;
  attemptsRemaining?: number;
  isHighestAttempt?: boolean;
  isFinalEvaluation?: boolean;
  confirmationDismissed?: boolean;
  discussionDate?: string;
  scholarSignatureDate?: string;
}

// Micro-target/goal for trainees
export interface MicroTarget {
  id: string;
  traineeId: string;
  createdBy: string;
  goalText: string;
  timeframe: 'daily' | 'weekly';
  targetDate: Date;
  createdDate: Date;
  status: 'active' | 'completed' | 'missed';
  completedDate?: Date;
}

// Attendance record with date tagging
export interface AttendanceRecord {
  date: Date;
  status: 'present' | 'absent' | 'excused';
  notes?: string;
}
