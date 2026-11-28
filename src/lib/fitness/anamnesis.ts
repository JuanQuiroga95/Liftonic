import { z } from 'zod'

// Adaptado de AnamnesisForm de Liftonic: conserva campos e historial, con labels rioplatenses.
export const CAMPOS_ANAMNESIS = [
  ['training_experience', '¿Hace cuánto entrenás en gimnasio?', 'text', 1],
  ['other_activities', 'Otras actividades deportivas', 'text', 1],
  ['occupation', 'Trabajo u ocupación', 'text', 1],
  ['injuries_conditions', 'Lesiones o molestias actuales', 'text', 1],
  ['medical_conditions', 'Enfermedades o condiciones de salud', 'text', 1],
  ['weekly_frequency', 'Días de entrenamiento por semana', 'number', 2],
  ['muscle_interests', 'Grupos musculares que te interesan', 'text', 2],
  ['exercise_preferences', 'Ejercicios preferidos o que querés evitar', 'text', 2],
  ['training_goal', 'Objetivo del entrenamiento', 'text', 2],
  ['specific_goals', 'Metas específicas y fechas', 'text', 2],
  ['sees_nutritionist', '¿Vas a nutricionista?', 'checkbox', 3],
  ['nutrition_tracking', 'Seguimiento de la alimentación', 'text', 3],
  ['sleep_hours', 'Horas de sueño por noche', 'number', 3],
  ['current_weight', 'Peso (kg)', 'number', 3],
  ['height', 'Altura (cm)', 'number', 3],
  ['age', 'Edad al completar este formulario', 'number', 3],
  ['split_preference', 'Cómo preferís distribuir el entrenamiento', 'text', 4],
  ['additional_comments', 'Comentarios adicionales', 'text', 4],
] as const
const texto = z.string().max(5000).default('')
export const anamnesisSchema = z.object({
  training_experience: texto, other_activities: texto, occupation: texto, injuries_conditions: texto, medical_conditions: texto,
  weekly_frequency: z.number().int().min(0).max(7).nullable().default(null), muscle_interests: texto, exercise_preferences: texto,
  training_goal: texto, specific_goals: texto, sees_nutritionist: z.boolean().default(false), nutrition_tracking: texto,
  sleep_hours: z.number().min(0).max(24).nullable().default(null), current_weight: z.number().positive().max(500).nullable().default(null),
  height: z.number().positive().max(260).nullable().default(null), age: z.number().int().min(0).max(120).nullable().default(null),
  split_preference: texto, additional_comments: texto,
})
