import pkg from '../../../../package.json'

// GET /api/cms/_transfer — what `tinyzoo pull` and `push` ask first: which tinyzoo this site runs,
// whether it has content (push needs none), and who is copying. See cmsTransfer.ts.
export default defineEventHandler(async (event) => {
  const { user } = await requireTransferCaller(event)
  const { empty, found } = await siteHasNoContent()
  return {
    tinyzoo: pkg.version,
    empty,
    content: found,
    by: { name: user.name, email: user.email },
  }
})
