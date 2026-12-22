"use server";
// Everything a form on the staff page can do. These run on the server.
// Each one checks the login itself, because anyone can send a request to a server action.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isStaff, logIn, logOut } from "../../server/auth";
import { deleteResult, saveResult, saveTeams } from "../../server/db";

const fail = (message: string): never => redirect(`/staff?error=${encodeURIComponent(message)}`);

async function staffOnly(work: () => Promise<void>) {
  if (!(await isStaff())) fail("Please log in again.");
  let problem: string | null = null;
  try {
    await work();
  } catch (error) {
    console.error(error);
    // Database errors carry a code. Don't show their details on screen.
    problem = error instanceof Error && !("code" in error) ? error.message : "Something went wrong. Try again.";
  }
  if (problem) fail(problem);
  revalidatePath("/");
  redirect("/staff");
}

export async function loginAction(form: FormData) {
  if (!(await logIn(String(form.get("password") ?? "")))) fail("Wrong password.");
  redirect("/staff");
}

export async function logoutAction() {
  await logOut();
  redirect("/staff");
}

export async function teamsAction(form: FormData) {
  await staffOnly(async () => {
    const names = String(form.get("teams") ?? "")
      .split("\n")
      .map((name) => name.trim())
      .filter(Boolean);
    if (names.some((name) => name.length > 40)) throw new Error("Keep team names to 40 characters.");
    if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) {
      throw new Error("Two teams have the same name.");
    }
    await saveTeams(names, form.get("replace") === "on");
  });
}

export async function reportAction(form: FormData) {
  await staffOnly(async () => {
    const [winner, scoreA, scoreB] = JSON.parse(String(form.get("choice")));
    const score: [number, number] | undefined = scoreA === undefined ? undefined : [scoreA, scoreB];
    await saveResult(Number(form.get("matchId")), winner, score);
  });
}

export async function undoAction(form: FormData) {
  await staffOnly(() => deleteResult(Number(form.get("matchId"))));
}
