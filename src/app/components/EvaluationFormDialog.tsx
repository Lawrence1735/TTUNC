import React, { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { RadioGroup, RadioGroupItem } from "./ui/radio-group";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { Separator } from "./ui/separator";
import { GraduationCap, AlertCircle } from "./ui/icons";
import { getCurrentRatingPeriod } from "../services/SemesterService";
import { DEFAULT_TALENT_KEY, SECTION_A_CRITERIA, SECTION_B_CRITERIA, SECTION_C_CRITERIA, normalizeTalentKey } from "../constants/evaluationCriteria";
import { getScholarshipPercentage } from "../utils/evaluationScoring";
import type { User } from "../App";
import type { Evaluation } from "./types";

interface EvaluationFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedTrainee: User;
  evaluationMode?: 'trainee_final' | 'scholar_renewal';
  evaluationForm: Evaluation;
  setEvaluationForm: (form: Evaluation) => void;
  onSubmit: () => void;
  calculateSectionATotal: () => number;
  calculateSectionAAverage: () => string;
  calculateSectionBTotal: () => number;
  calculateSectionBAverage: () => string;
  calculateSectionCTotal: () => number;
  calculateSectionCAverage: () => string;
  calculateOverallRating: () => string;
  getAdjectivalRating: () => string;
  currentUser: User;
  isDisabled?: boolean;
  disabledReason?: string;
  attemptsUsed?: number;
  maxAttempts?: number;
  highestScore?: number | null;
}

export function EvaluationFormDialog(props: EvaluationFormDialogProps) {
  const {
    open,
    onOpenChange,
    selectedTrainee,
    evaluationForm,
    setEvaluationForm,
    onSubmit,
    calculateSectionATotal,
    calculateSectionAAverage,
    calculateSectionBTotal,
    calculateSectionBAverage,
    calculateSectionCTotal,
    calculateSectionCAverage,
    calculateOverallRating,
    getAdjectivalRating,
    currentUser,
    evaluationMode = 'trainee_final',
    isDisabled = false,
    disabledReason,
    attemptsUsed = 0,
    maxAttempts = 3,
    highestScore = null,
  } = props;

  const [showConfirm, setShowConfirm] = useState(false);
  const isScholarRenewal = evaluationMode === 'scholar_renewal';
  const talentKey = normalizeTalentKey(String(selectedTrainee?.talentGroup || currentUser?.talentGroup || ''));
  const sectionAList = SECTION_A_CRITERIA[talentKey] || SECTION_A_CRITERIA[DEFAULT_TALENT_KEY];
  const sectionBList = SECTION_B_CRITERIA[talentKey] || SECTION_B_CRITERIA[DEFAULT_TALENT_KEY];
  const sectionCList = SECTION_C_CRITERIA[talentKey] || SECTION_C_CRITERIA[DEFAULT_TALENT_KEY];
  const sectionATitle = 'Section I - Training Performance (25%)';
  const sectionBTitle = talentKey === 'marching-band'
    ? 'Section II - Musical Performance (60%)'
    : talentKey === 'glee-club'
    ? 'Section II - Vocal Performance (60%)'
    : talentKey === 'dance-club'
    ? 'Section II - Dance Performance (60%)'
    : 'Section II - Majorette Performance (60%)';
  const sectionCTitle = 'Section III - Character and Commitment (15%)';
  const nextAttempt = Math.min(attemptsUsed + 1, maxAttempts);
  const evaluationTitle = isScholarRenewal
    ? 'Renewal Evaluation - Performance Appraisal'
    : 'Final Evaluation - Performance Appraisal';
  const submitButtonLabel = isScholarRenewal ? 'Submit Renewal Evaluation' : 'Submit Final Evaluation';
  const dialogWidthClass = 'max-w-[98vw] lg:max-w-[94vw] xl:max-w-[94vw]';

  const updateSectionA = (field: string, value: number) => {
    const updated: Evaluation = { ...evaluationForm, sectionA: { ...evaluationForm.sectionA!, [field]: value } };
    setEvaluationForm(updated);
  };

  const updateSectionB = (field: string, value: number) => {
    const updated: Evaluation = { ...evaluationForm, sectionB: { ...evaluationForm.sectionB!, [field]: value } };
    setEvaluationForm(updated);
  };

  const updateSectionC = (field: string, value: number) => {
    const updated: Evaluation = { ...evaluationForm, sectionC: { ...evaluationForm.sectionC!, [field]: value } };
    setEvaluationForm(updated);
  };

  React.useEffect(() => {
    if (selectedTrainee && open) {
      const today = new Date().toISOString().split("T")[0];
      const updated: Evaluation = {
        ...evaluationForm,
        scholarName: selectedTrainee.name || "",
        talentUnit: selectedTrainee.talentGroup || currentUser?.talentGroup || "",
        ratingPeriod: getCurrentRatingPeriod(),
        ratedBy: currentUser?.name || "",
        ratedDate: today
      };
      setEvaluationForm(updated);
    }
  }, [selectedTrainee, open, currentUser?.name, currentUser?.talentGroup]);

  const autoScholarship = getScholarshipPercentage(Math.round(parseFloat(calculateOverallRating()) * 25));
  const RATING_VALUES = [1, 2, 3, 4];
  const RATING_LABELS: Record<number, string> = {
    1: 'Needs Improvement',
    2: 'Satisfactory',
    3: 'Good',
    4: 'Excellent',
  };
  const summaryRecommendation = isScholarRenewal
    ? evaluationForm.recommendForRenewal === true
      ? 'Recommended for Renewal'
      : evaluationForm.recommendForRenewal === false
      ? 'Not Recommended'
      : 'Not selected'
    : evaluationForm.finalRecommendation === 'accepted'
    ? 'Accepted as Talent Scholar'
    : evaluationForm.finalRecommendation === 'accepted_probation'
    ? 'Accepted with Probation'
    : evaluationForm.finalRecommendation === 'waitlisted'
    ? 'Waitlisted'
    : evaluationForm.finalRecommendation === 'not_qualified'
    ? 'Not Qualified'
    : 'Not selected';


  const RatingButton = ({ value, currentValue, onClick }: { value: number; currentValue: number; onClick: () => void }) => (
    <button
      type="button"
      onClick={onClick}
      className={`w-7 h-7 rounded border transition-all text-xs ${
        currentValue === value
          ? "bg-blue-500 border-blue-500 text-white"
          : "border-gray-300 hover:border-gray-400"
      }`}
    >
      {value}
    </button>
  );

  const ratingHeaders = RATING_VALUES.map(v => (
    <TableHead key={v} className="text-center w-[10%] text-xs py-1.5">
      <div>{v}</div>
      <div className="text-[10px] text-[#6c757d] font-normal leading-tight">{RATING_LABELS[v]}</div>
    </TableHead>
  ));

  const ratingCells = (currentValue: number, onUpdate: (v: number) => void) =>
    RATING_VALUES.map(val => (
      <TableCell key={val} className="text-center py-1.5">
        <RatingButton value={val} currentValue={currentValue} onClick={() => onUpdate(val)} />
      </TableCell>
    ));

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className={`${dialogWidthClass} max-h-[82vh] flex flex-col p-0`}>
          <DialogHeader className="px-4 sm:px-6 pt-2.5 sm:pt-3 pb-2 shrink-0 border-b">
            <DialogTitle className="text-lg sm:text-xl">{evaluationTitle}</DialogTitle>
            <DialogDescription className="text-xs sm:text-sm">
              University of Nueva Caceres - Office of the Dean of Student and Alumni Affairs
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-1.5">
            <div className="space-y-1.5 pb-1.5">
              <div className="pb-0">
                <Card className="border border-[#E2E8F0] bg-[#F8FAFC] shadow-sm">
                  <CardHeader className="py-0.5">
                    <CardTitle className="text-xs sm:text-sm flex items-center gap-1.5">
                      <GraduationCap className="w-4 h-4 text-[#7A1E1E]" />
                      Evaluation Summary
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0 pb-1.5">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-1.5">
                      <div className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5">
                        <p className="text-xs sm:text-sm font-semibold text-[#0F172A] mb-0.5">Evaluation Information</p>
                        <p className="text-xs sm:text-sm text-[#475569] leading-tight"><strong>Talent Scholar:</strong> {evaluationForm.scholarName || '-'}</p>
                        <p className="text-xs sm:text-sm text-[#475569] leading-tight"><strong>Rating Period:</strong> {evaluationForm.ratingPeriod || '-'}</p>
                        <p className="text-xs sm:text-sm text-[#475569] leading-tight"><strong>Date Rated:</strong> {evaluationForm.ratedDate || '-'}</p>
                      </div>

                      <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden">
                        <div className="grid grid-cols-2 gap-1 px-2.5 py-1 text-center">
                          <div>
                            <p className="text-xs text-[#6c757d]">Overall Rating</p>
                            <p className="text-base font-bold mt-0.5 text-[#0F172A] leading-none">{calculateOverallRating()}</p>
                            <p className="text-[10px] text-[#6c757d]">out of 4.00</p>
                          </div>
                          <div>
                            <p className="text-xs text-[#6c757d]">Adjectival Rating</p>
                            <p className="text-sm sm:text-base font-bold mt-0.5 text-[#0F172A] leading-none">{getAdjectivalRating()}</p>
                            <p className="text-[10px] text-[#6c757d]">Performance Level</p>
                          </div>
                        </div>
                        <div className="border-t border-[#E2E8F0] px-2.5 py-1 flex items-center justify-between gap-2">
                          <p className="text-xs text-[#6c757d]">Recommendation</p>
                          <p className="text-xs font-semibold text-[#0F172A] text-right">{summaryRecommendation}</p>
                        </div>
                        <div className="border-t border-[#E2E8F0] px-2.5 py-1 flex items-center justify-between gap-2 bg-[#fffafa]">
                          <p className="text-xs text-[#6c757d]">Scholarship Grant</p>
                          <p className="text-xs sm:text-sm font-bold text-[#7A1E1E]">{autoScholarship}%</p>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
                <div className="mt-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-2 text-[11px] text-[#475569] space-y-1">
                  <p><span className="font-semibold text-[#334155]">Rating Scale:</span></p>
                  <p><span className="font-semibold">Excellent (4 points):</span> Consistently exceeds expectations and demonstrates exceptional ability and commitment.</p>
                  <p><span className="font-semibold">Good (3 points):</span> Frequently meets or exceeds expectations and shows strong, consistent performance.</p>
                  <p><span className="font-semibold">Satisfactory (2 points):</span> Meets basic expectations and demonstrates acceptable performance.</p>
                  <p><span className="font-semibold">Needs Improvement (1 point):</span> Does not yet meet expectations and requires further development.</p>
                </div>
              </div>

              <Card>
                <CardHeader className="pb-1.5 pt-2.5">
                  <CardTitle className="text-sm sm:text-base">{sectionATitle}</CardTitle>
                </CardHeader>
                <CardContent className="pt-1.5">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-gray-50">
                          <TableHead className="w-[60%] text-xs py-1.5">Criteria</TableHead>
                          {ratingHeaders}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {sectionAList.map((label, idx) => {
                          const key = `criterion${idx + 1}`;
                          const value = Number((evaluationForm.sectionA as any)?.[key] || 0);
                          return (
                            <TableRow key={key} className={idx % 2 === 1 ? 'bg-gray-50/50' : ''}>
                              <TableCell className="py-1.5 text-xs sm:text-sm leading-tight">{label}</TableCell>
                              {ratingCells(value, v => updateSectionA(key, v))}
                            </TableRow>
                          );
                        })}
                        <TableRow className="bg-gray-100 font-medium text-xs sm:text-sm">
                          <TableCell className="py-1.5">Total for Part A</TableCell>
                          <TableCell colSpan={4} className="text-center py-1.5">{calculateSectionATotal()}</TableCell>
                        </TableRow>
                        <TableRow className="bg-gray-100 font-medium text-xs sm:text-sm">
                          <TableCell className="py-1.5">Average</TableCell>
                          <TableCell colSpan={4} className="text-center py-1.5">{calculateSectionAAverage()}</TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-1.5 pt-2.5">
                  <CardTitle className="text-sm sm:text-base">{sectionBTitle}</CardTitle>
                </CardHeader>
                <CardContent className="pt-1.5">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-gray-50">
                          <TableHead className="w-[60%] text-xs py-1.5">Criteria</TableHead>
                          {ratingHeaders}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {sectionBList.map((label, idx) => {
                          const key = `criterion${idx + 1}`;
                          const value = Number((evaluationForm.sectionB as any)?.[key] || 0);
                          return (
                            <TableRow key={key} className={idx % 2 === 1 ? 'bg-gray-50/50' : ''}>
                              <TableCell className="py-1.5 text-xs sm:text-sm leading-tight">{label}</TableCell>
                              {ratingCells(value, v => updateSectionB(key, v))}
                            </TableRow>
                          );
                        })}
                        <TableRow className="bg-gray-100 font-medium text-xs sm:text-sm">
                          <TableCell className="py-1.5">Total for Part B</TableCell>
                          <TableCell colSpan={4} className="text-center py-1.5">{calculateSectionBTotal()}</TableCell>
                        </TableRow>
                        <TableRow className="bg-gray-100 font-medium text-xs sm:text-sm">
                          <TableCell className="py-1.5">Average</TableCell>
                          <TableCell colSpan={4} className="text-center py-1.5">{calculateSectionBAverage()}</TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-1.5 pt-2.5">
                  <CardTitle className="text-sm sm:text-base">{sectionCTitle}</CardTitle>
                </CardHeader>
                <CardContent className="pt-1.5">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-gray-50">
                          <TableHead className="w-[60%] text-xs py-1.5">Criteria</TableHead>
                          {ratingHeaders}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {sectionCList.map((label, idx) => {
                          const key = `criterion${idx + 1}`;
                          const value = Number((evaluationForm.sectionC as any)?.[key] || 0);
                          return (
                            <TableRow key={key} className={idx % 2 === 1 ? 'bg-gray-50/50' : ''}>
                              <TableCell className="py-1.5 text-xs sm:text-sm leading-tight">{label}</TableCell>
                              {ratingCells(value, v => updateSectionC(key, v))}
                            </TableRow>
                          );
                        })}
                        <TableRow className="bg-gray-100 font-medium text-xs sm:text-sm">
                          <TableCell className="py-1.5">Total for Part C</TableCell>
                          <TableCell colSpan={4} className="text-center py-1.5">{calculateSectionCTotal()}</TableCell>
                        </TableRow>
                        <TableRow className="bg-gray-100 font-medium text-xs sm:text-sm">
                          <TableCell className="py-1.5">Average</TableCell>
                          <TableCell colSpan={4} className="text-center py-1.5">{calculateSectionCAverage()}</TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2 pt-2.5">
                  <CardTitle className="text-sm sm:text-base">Performance Feedback</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5 pt-1.5">
                  <div>
                    <Label htmlFor="strengths" className="text-xs sm:text-sm text-[#6c757d]">Talent Scholar's Strengths</Label>
                    <Textarea
                      id="strengths"
                      value={evaluationForm.strengths || ""}
                      onChange={e => setEvaluationForm({ ...evaluationForm, strengths: e.target.value })}
                      rows={2}
                      className="mt-1 text-xs sm:text-sm"
                      placeholder="Describe the scholar's key strengths and positive attributes..."
                    />
                  </div>
                  <div>
                    <Label htmlFor="improvements" className="text-xs sm:text-sm text-[#6c757d]">
                      {isScholarRenewal ? 'Areas for Improvement / Reason if Not Qualified' : 'Areas for Improvement'}
                    </Label>
                    <Textarea
                      id="improvements"
                      value={evaluationForm.improvements || ""}
                      onChange={e => setEvaluationForm({ ...evaluationForm, improvements: e.target.value })}
                      rows={2}
                      className="mt-1 text-xs sm:text-sm"
                      placeholder={isScholarRenewal ? 'Describe why the scholar did not qualify, if applicable...' : 'Identify areas where the scholar can improve...'}
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2 pt-2.5">
                  <CardTitle className="text-sm sm:text-base">Recommendation & Evaluation Details</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3.5 pt-1.5">
                  {isScholarRenewal ? (
                    <div>
                      <Label className="text-xs sm:text-sm text-[#6c757d] mb-2 block">Recommended for renewal?</Label>
                      <RadioGroup
                        value={evaluationForm.recommendForRenewal === true ? "yes" : evaluationForm.recommendForRenewal === false ? "no" : ""}
                        onValueChange={value => setEvaluationForm({ ...evaluationForm, recommendForRenewal: value === "yes" })}
                        className="flex gap-4"
                      >
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="yes" id="renewal-yes" />
                          <Label htmlFor="renewal-yes" className="cursor-pointer">Yes</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="no" id="renewal-no" />
                          <Label htmlFor="renewal-no" className="cursor-pointer">No</Label>
                        </div>
                      </RadioGroup>
                    </div>
                  ) : (
                    <div>
                      <Label className="text-xs sm:text-sm text-[#6c757d] mb-2 block">Final Recommendation</Label>
                      <RadioGroup
                        value={evaluationForm.finalRecommendation || ''}
                        onValueChange={value => setEvaluationForm({ ...evaluationForm, finalRecommendation: value as any })}
                        className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                      >
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="accepted" id="rec-accepted" />
                          <Label htmlFor="rec-accepted" className="cursor-pointer">
                            Accepted as Talent Scholar
                            <span className="ml-1 text-xs text-[#64748B]">(75% and above)</span>
                          </Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="accepted_probation" id="rec-probation" />
                          <Label htmlFor="rec-probation" className="cursor-pointer">
                            Accepted with Probation
                            <span className="ml-1 text-xs text-[#64748B]">(75% and above)</span>
                          </Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="waitlisted" id="rec-waitlisted" />
                          <Label htmlFor="rec-waitlisted" className="cursor-pointer">
                            Waitlisted
                            <span className="ml-1 text-xs text-[#64748B]">(60% to 74%)</span>
                          </Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="not_qualified" id="rec-not-qualified" />
                          <Label htmlFor="rec-not-qualified" className="cursor-pointer">
                            Not Qualified
                            <span className="ml-1 text-xs text-[#64748B]">(below 60%)</span>
                          </Label>
                        </div>
                      </RadioGroup>
                    </div>
                  )}
                  <Separator />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs sm:text-sm text-[#6c757d]">Rated By</Label>
                      <p className="mt-0.5 text-xs sm:text-sm text-[#1a1a1a] py-1">{evaluationForm.ratedBy || ""}</p>
                    </div>
                    <div>
                      <Label className="text-xs sm:text-sm text-[#6c757d]">Date Rated</Label>
                      <p className="mt-0.5 text-xs sm:text-sm text-[#1a1a1a] py-1">
                        {evaluationForm.ratedDate
                          ? new Date(evaluationForm.ratedDate).toLocaleDateString("en-US", {
                              month: "long",
                              day: "numeric",
                              year: "numeric"
                            })
                          : "-"}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>

          <DialogFooter className="px-3 sm:px-6 py-2.5 shrink-0 border-t border-[#E5E7EB]">
            <div className="flex w-full items-center justify-between gap-2">
              <p className="text-xs text-[#64748B]">
                Attempt {nextAttempt} of {maxAttempts}
                {highestScore !== null ? ` · Highest score: ${highestScore}/100` : ''}
              </p>
              {isDisabled && disabledReason ? (
                <p className="text-xs text-[#b91c1c] mr-1">{disabledReason}</p>
              ) : null}
              <Button
                onClick={() => setShowConfirm(true)}
                disabled={isDisabled}
                className="bg-[#7A1E1E] hover:bg-[#6A1919] disabled:opacity-60 disabled:cursor-not-allowed"
              >
              {submitButtonLabel}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showConfirm} onOpenChange={setShowConfirm}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[#7A1E1E]">
              <AlertCircle className="w-5 h-5" />
              Confirm Submission
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to submit this evaluation? <strong>This action cannot be undone.</strong>
            </DialogDescription>
          </DialogHeader>
          <div className="bg-[#7A1E1E]/5 border border-[#7A1E1E]/20 rounded-lg p-3 text-sm space-y-1">
            <p>
              <span className="text-[#6c757d]">Scholar:</span> <strong>{evaluationForm.scholarName || ""}</strong>
            </p>
            <p>
              <span className="text-[#6c757d]">Overall Rating:</span>{" "}
              <strong>{calculateOverallRating()} - {getAdjectivalRating()}</strong>
            </p>
            <p>
              <span className="text-[#6c757d]">Scholarship:</span> <strong>{autoScholarship}%</strong>
            </p>
          </div>
          <DialogFooter className="gap-2 flex-row justify-end">
            <Button variant="outline" onClick={() => setShowConfirm(false)}>
              Cancel
            </Button>
            <Button
              className="bg-[#7A1E1E] hover:bg-[#6A1919]"
              onClick={() => {
                setShowConfirm(false);
                onSubmit();
              }}
            >
              Yes, Submit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
