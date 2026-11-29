export type TalentEvaluationKey = 'marching-band' | 'glee-club' | 'dance-club' | 'majorettes';

export const SECTION_A_CRITERIA: Record<TalentEvaluationKey, string[]> = {
  'marching-band': [
    'Consistent attendance during training sessions and rehearsals',
    'Punctuality and preparedness for rehearsals and performances',
    'Active participation and effort during training activities',
    "Ability to follow the conductor's instructions and musical directions",
    'Demonstrates cooperation, teamwork, and support toward fellow band members',
  ],
  'glee-club': [
    'Attends rehearsals and training sessions regularly and punctually',
    'Comes prepared and demonstrates discipline during practices',
    'Actively participates in vocal and performance activities',
    'Accepts feedback and applies coaching for improvement',
    'Shows consistent growth in skills and performance readiness',
  ],
  'dance-club': [
    'Attendance and punctuality in rehearsals and training sessions',
    'Preparedness, focus, and discipline during practices',
    'Active participation and willingness to learn new techniques',
    'Application of corrections and feedback from instructors',
    'Progress and improvement in dance skills and performance readiness',
  ],
  'majorettes': [
    'Attendance and punctuality in rehearsals and training sessions',
    'Preparedness, discipline, and focus during practices',
    'Mastery of basic majorette techniques, movements, and routines',
    'Proper handling and coordination of baton/equipment skills',
    'Application of coaching, corrections, and continuous improvement',
  ],
};

export const SECTION_B_CRITERIA: Record<TalentEvaluationKey, string[]> = {
  'marching-band': [
    'Performs assigned musical pieces accurately and with proper interpretation',
    'Demonstrates proper instrument technique, hand position, and playing posture',
    'Maintains correct rhythm, tempo, and timing throughout the performance',
    'Demonstrates ability to read and interpret musical notation',
    'Produces clear tone quality with appropriate dynamics and musical expression',
    'Performs scales, technical exercises, and assigned drills correctly',
    'Demonstrates ensemble skills, including balance, intonation, and synchronization with the band',
  ],
  'glee-club': [
    'Pitch accuracy and vocal stability.',
    'Tone quality and vocal technique.',
    'Breath control, diction, and projection.',
    'Rhythm, timing, and musical accuracy.',
    'Expression, interpretation, and emotional connection.',
    'Ability to blend, harmonize, and perform as part of the ensemble.',
    'Confidence and stage presence during performances.',
  ],
  'dance-club': [
    'Mastery of dance techniques, steps, and choreography.',
    'Body control, coordination, balance, and flexibility.',
    'Rhythm, timing, musicality, and synchronization.',
    'Energy, expression, and ability to communicate through movement.',
    'Stage presence, confidence, and performance quality.',
    'Ability to work with a group and maintain formation/ensemble unity.',
    'Creativity, artistry, and interpretation of choreography.',
  ],
  'majorettes': [
    'Precision and accuracy of marching formations and routines.',
    'Baton handling skills, coordination, and control.',
    'Timing, rhythm, synchronization, and musical interpretation.',
    'Body posture, grace, confidence, and stage presence.',
    'Energy, enthusiasm, and audience engagement during performances.',
    'Ability to perform complex routines with consistency and discipline.',
    'Teamwork and synchronization with the majorette group.',
  ],
};

export const SECTION_C_CRITERIA: Record<TalentEvaluationKey, string[]> = {
  'marching-band': [
    'Demonstrates discipline and professionalism as a band member.',
    'Shows respect toward conductors, officers, trainers, and fellow members.',
    'Demonstrates willingness to learn, accept feedback, and improve skills.',
    'Shows dedication and commitment to band activities and responsibilities.',
    'Represents the university with pride, responsibility, and positive conduct.',
  ],
  'glee-club': [
    'Demonstrates respect toward fellow members, leaders, and mentors.',
    'Shows responsibility and dependability.',
    'Works positively and cooperatively with the ensemble.',
    'Demonstrates commitment to rehearsals, performances, and club activities.',
    'Serves as a positive representative of the Glee Club.',
  ],
  'dance-club': [
    'Demonstrates respect toward instructors, officers, and fellow members.',
    'Shows responsibility, reliability, and commitment to club activities.',
    'Maintains a positive attitude and willingness to collaborate.',
    'Demonstrates perseverance, discipline, and dedication to improvement.',
    'Represents the Dance Club with professionalism and good character.',
  ],
  'majorettes': [
    'Demonstrates respect toward coaches, leaders, and fellow members.',
    'Shows responsibility and reliability in club/team activities.',
    'Maintains discipline, confidence, and a positive attitude.',
    'Demonstrates teamwork, cooperation, and support for teammates.',
    'Represents the Majorette Team with professionalism and pride.',
  ],
};

export const DEFAULT_TALENT_KEY: TalentEvaluationKey = 'marching-band';

export function normalizeTalentKey(group?: string | null): TalentEvaluationKey {
  const raw = String(group || '').toLowerCase();
  if (raw.includes('marching') || raw.includes('band')) return 'marching-band';
  if (raw.includes('glee')) return 'glee-club';
  if (raw.includes('dance')) return 'dance-club';
  if (raw.includes('majorette')) return 'majorettes';
  return DEFAULT_TALENT_KEY;
}
