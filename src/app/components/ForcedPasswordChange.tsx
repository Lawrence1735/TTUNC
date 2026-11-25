import { useState } from "react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Alert, AlertDescription } from "./ui/alert";

interface ForcedPasswordChangeProps {
  userName: string;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onLogout: () => void;
}

/** Shown before anything else when a turnover account still uses its temporary password. */
export function ForcedPasswordChange({ userName, onChangePassword, onLogout }: ForcedPasswordChangeProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const validationError =
    newPassword.length < 8
      ? "The new password must be at least 8 characters."
      : newPassword !== confirmPassword
        ? "The new passwords do not match."
        : newPassword === currentPassword
          ? "The new password must be different from the temporary password."
          : null;

  const submit = async () => {
    if (validationError) {
      setError(validationError);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onChangePassword(currentPassword, newPassword);
    } catch (err) {
      const message = (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      setError(message ?? "Could not change the password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-6 rounded-lg border border-[#E0E0E0] bg-white p-6">
        <div className="space-y-2">
          <h1 className="text-xl font-semibold text-[#1A1A1A]">Change your temporary password</h1>
          <p className="text-sm text-[#6C757D]">
            Hi {userName}. Your account was created with a temporary password. Set a new password to continue.
          </p>
        </div>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="forced-current-password">Temporary password</Label>
            <Input
              id="forced-current-password"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="forced-new-password">New password (min. 8 characters)</Label>
            <Input
              id="forced-new-password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="forced-confirm-password">Confirm new password</Label>
            <Input
              id="forced-confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>
        </div>
        <div className="flex justify-between gap-2">
          <Button variant="outline" onClick={onLogout} disabled={submitting}>
            Sign out
          </Button>
          <Button
            onClick={submit}
            disabled={submitting || !currentPassword || !newPassword || !confirmPassword}
          >
            {submitting ? "Saving..." : "Change password"}
          </Button>
        </div>
      </div>
    </div>
  );
}
