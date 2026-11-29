import { useState } from 'react';
import { TabsContent } from './ui/tabs';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card';
import { Badge } from './ui/badge';
import { FileText } from './ui/icons';
import { ScholarshipRenewalReportsPanel } from './ScholarshipRenewalReportsPanel';
import {
  DEFAULT_TALENT_KEY,
  SECTION_A_CRITERIA,
  SECTION_B_CRITERIA,
  SECTION_C_CRITERIA,
} from '../constants/evaluationCriteria';

interface DirectorScholarshipTabProps {
  trainees: any[];
  allScholars: any[];
  evaluations: any[];
  getScoreColor: (score: number) => string;
  isDanceClub: boolean;
  isMarchingBand: boolean;
  isGleeClub: boolean;
  onRenewalDataChanged?: () => void;
  onEvaluateScholar?: (userId: number) => void;
  renewalRefreshKey?: number;
  focusScholar?: { userId: number; nonce: number; term?: { semester: string; year: number } } | null;
  keepMounted?: boolean;
}

export function DirectorScholarshipTab({
  allScholars,
  evaluations,
  isDanceClub,
  isMarchingBand,
  isGleeClub,
  onRenewalDataChanged,
  onEvaluateScholar,
  renewalRefreshKey,
  focusScholar,
  keepMounted = false,
}: DirectorScholarshipTabProps) {
  const [renewalTerm, setRenewalTerm] = useState({ semester: '1st', year: new Date().getFullYear() });

  const talentKey = isMarchingBand
    ? 'marching-band'
    : isGleeClub
    ? 'glee-club'
    : isDanceClub
    ? 'dance-club'
    : 'majorettes';
  const sectionAList = SECTION_A_CRITERIA[talentKey as keyof typeof SECTION_A_CRITERIA] || SECTION_A_CRITERIA[DEFAULT_TALENT_KEY];
  const sectionBList = SECTION_B_CRITERIA[talentKey as keyof typeof SECTION_B_CRITERIA] || SECTION_B_CRITERIA[DEFAULT_TALENT_KEY];
  const sectionCList = SECTION_C_CRITERIA[talentKey as keyof typeof SECTION_C_CRITERIA] || SECTION_C_CRITERIA[DEFAULT_TALENT_KEY];
  const sectionATitle = 'Section I: Training Performance';
  const sectionBTitle = talentKey === 'marching-band'
    ? 'Section II: Musical Performance'
    : talentKey === 'glee-club'
    ? 'Section II: Vocal Performance'
    : talentKey === 'dance-club'
    ? 'Section II: Dance Performance'
    : 'Section II: Majorette Performance';
  const totalCriteriaItems = sectionAList.length + sectionBList.length + sectionCList.length;

  return (
    <TabsContent
      value="scholarship"
      id="tab-panel-scholarship"
      role="tabpanel"
      aria-label="Scholarship"
      className="space-y-6"
      forceMount={keepMounted ? true : undefined}
    >
      <ScholarshipRenewalReportsPanel
        role="director"
        scholars={allScholars}
        evaluations={evaluations}
        onDataChanged={onRenewalDataChanged}
        term={renewalTerm}
        onTermChange={setRenewalTerm}
        onEvaluateScholar={onEvaluateScholar}
        refreshKey={renewalRefreshKey}
        focusScholar={focusScholar}
      />

      {/* Evaluation Requirements */}
      <Card className="border-[1.6px] border-[#e0e0e0] shadow-md">
        <CardHeader>
          <CardTitle className="flex items-center">
            <FileText className="w-5 h-5 mr-2" />
            Scholarship Renewal Evaluation Criteria
          </CardTitle>
          <CardDescription>Performance evaluation sections and rating structure</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-[0_1px_8px_rgba(15,23,42,0.04)]">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b border-slate-300 bg-[#EEF2F7]">
                    <th className="text-left px-4 py-3 text-slate-800 font-medium">Section</th>
                    <th className="text-left px-4 py-3 text-slate-800 font-medium">Criteria Items</th>
                    <th className="text-center px-4 py-3 text-slate-800 font-medium">Items</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-slate-200 hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3.5 font-medium text-slate-800">{sectionATitle} (25%)</td>
                    <td className="px-4 py-3.5 text-sm text-slate-600">
                      {sectionAList.join(', ')}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <Badge className="bg-[#7A1E1E]">{sectionAList.length} items</Badge>
                    </td>
                  </tr>
                  <tr className="border-b border-slate-200 hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3.5 font-medium text-slate-800">{sectionBTitle} (60%)</td>
                    <td className="px-4 py-3.5 text-sm text-slate-600">
                      {sectionBList.join(', ')}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <Badge className="bg-[#7A1E1E]">{sectionBList.length} items</Badge>
                    </td>
                  </tr>
                  <tr className="border-b border-slate-200 hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3.5 font-medium text-slate-800">Section III: Character and Commitment (15%)</td>
                    <td className="px-4 py-3.5 text-sm text-slate-600">
                      {sectionCList.join(', ')}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <Badge className="bg-[#7A1E1E]">{sectionCList.length} items</Badge>
                    </td>
                  </tr>
                  <tr className="bg-slate-50">
                    <td colSpan={2} className="px-4 py-3.5 font-medium text-right text-slate-800">TOTAL EVALUATION ITEMS</td>
                    <td className="px-4 py-3.5 text-center">
                      <Badge className="bg-green-600">{totalCriteriaItems} items</Badge>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="mt-4 space-y-3">
              <div className="p-3 bg-blue-50 border-l-4 border-blue-600 rounded">
                <p className="text-sm font-medium">Rating Scale for Each Criterion:</p>
                <ul className="text-sm text-[#6c757d] mt-2 space-y-1 ml-4">
                  <li>• <span className="font-medium">Excellent (4 points):</span> Consistently exceeds expectations and demonstrates exceptional ability and commitment.</li>
                  <li>• <span className="font-medium">Good (3 points):</span> Frequently meets or exceeds expectations and shows strong, consistent performance.</li>
                  <li>• <span className="font-medium">Satisfactory (2 points):</span> Meets basic expectations and demonstrates acceptable performance.</li>
                  <li>• <span className="font-medium">Needs Improvement (1 point):</span> Does not yet meet expectations and requires further development.</li>
                </ul>
              </div>

              <div className="p-3 bg-amber-50 border-l-4 border-amber-600 rounded">
                <p className="text-sm font-medium">Scholarship Percentage Options:</p>
                <ul className="text-sm text-[#6c757d] mt-2 space-y-1 ml-4">
                  <li>• <span className="font-medium">100%</span> - Full scholarship grant</li>
                  <li>• <span className="font-medium">50%</span> - Half scholarship grant</li>
                </ul>
              </div>

              <div className="p-4 bg-gray-50 rounded-lg border-2 border-[#7A1E1E]">
                <p className="font-medium text-center mb-2">Overall Rating Calculation</p>
                <p className="text-sm text-[#6c757d] text-center">
                  Section score = (section average / 4) x section weight. Total score = Section I + Section II + Section III (out of 100).
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

    </TabsContent>
  );
}
