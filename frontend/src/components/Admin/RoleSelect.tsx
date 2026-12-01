import type { UserRole } from "@/client"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ROLE_LABELS } from "@/lib/permissions"

interface RoleSelectProps {
  value: UserRole
  onChange: (value: UserRole) => void
  disabled?: boolean
}

const RoleSelect = ({ value, onChange, disabled }: RoleSelectProps) => (
  <Select
    value={value}
    onValueChange={(v) => onChange(v as UserRole)}
    disabled={disabled}
  >
    <SelectTrigger className="w-full" aria-label="Role">
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      {(Object.keys(ROLE_LABELS) as UserRole[]).map((role) => (
        <SelectItem key={role} value={role}>
          {ROLE_LABELS[role]}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
)

export default RoleSelect
