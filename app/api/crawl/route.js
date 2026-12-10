export async function POST() {
  return Response.json({error:'El rastreo en tiempo real está desactivado. Utiliza /api/search.'},{status:410});
}
