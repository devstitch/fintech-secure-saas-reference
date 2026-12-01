import { z } from "zod";

const email = z.string().trim().email().max(254).transform((v) => v.toLowerCase());
const password = z.string().min(12).max(128);

export const Login = z.object({ email, password }).strict();
export const Register = Login;

export type LoginInput = z.infer<typeof Login>;
export type RegisterInput = z.infer<typeof Register>;
