-- R04 : bonus d'XP quand une soirée est validée. Additive ; la valeur d'enum n'est pas utilisée dans cette migration.
ALTER TYPE "XpReason" ADD VALUE IF NOT EXISTS 'SESSION_VALIDATED_BONUS';
