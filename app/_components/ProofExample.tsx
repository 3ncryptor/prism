import { Status } from "@/components/ui/Status";
import { Table } from "@/components/ui/Table";

/** The product itself, on a made-up resume, in place of feature cards. */
export function ProofExample() {
  return (
    <Table caption="Three requirements and what one resume shows for each" stacks>
      <thead>
        <tr>
          <th scope="col">The company asks for</th>
          <th scope="col">What the resume says</th>
          <th scope="col">Prism&apos;s mark</th>
        </tr>
      </thead>
      <tbody className="[&_mark]:rounded [&_mark]:bg-(--proof) [&_mark]:text-inherit">
        <tr>
          <th scope="row">Building REST APIs</th>
          <td>
            &ldquo;Built the <mark>order API in FastAPI</mark>, used by 400 students&rdquo;
          </td>
          <td>
            <Status tone="good">Used, with a result</Status>
          </td>
        </tr>
        <tr>
          <th scope="row">Docker</th>
          <td>
            &ldquo;Python, <mark>Docker</mark>, Git&rdquo;
          </td>
          <td>
            <Status tone="warning">Only listed</Status>
          </td>
        </tr>
        <tr>
          <th scope="row">Kubernetes</th>
          <td className="text-soft">Nothing found</td>
          <td>
            <Status tone="quiet">Not shown</Status>
          </td>
        </tr>
      </tbody>
    </Table>
  );
}
