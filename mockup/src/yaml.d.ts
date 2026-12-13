/** The type of a YAML file of the design, read as data. */
declare module "@design/*.yaml" {
  const data: Record<string, unknown>;
  export default data;
}
