import { describe, expect, it } from 'vitest';
import {
  isCandidate,
  locateProject,
  normaliseCoordinates,
  parseCoordinate,
  parseCompletedList,
  parseIndianDate,
  parseProjectDetails,
} from './parse';

// Synthetic pages shaped like the portal's markup (no real RERA content).
const LIST = `
<table><thead><tr><th>S.No</th><th>REGISTRATION NO</th></tr></thead><tbody>
<tr><td> 1 </td><td>PRM/KA/RERA/1251/446/PR/010101/000001</td><td>ACME HOMES &amp; CO </td><td>ACME GREENS</td>
  <td><b><a id="1234" onclick="return showFileApplicationPreview(this);"><i></i></a></b></td>
  <td>Residential/Group Housing</td><td>Bengaluru Urban</td><td>Bengaluru East</td><td> 31/12/2026 </td><td>22/11/2025</td></tr>
<tr><td>2</td><td>PRM/KA/RERA/1251/446/PR/010101/000002</td><td>PLOT CO</td><td>PLOT ONE</td>
  <td><a id="99"></a></td><td>Plotted Development</td><td>Bengaluru Urban</td><td>Anekal</td><td>01/01/2027</td><td></td></tr>
<tr><td>3</td><td>PRM/KA/RERA/1250/301/PR/010101/000003</td><td>NORTH CO</td><td>AIRPORT VIEW</td>
  <td><a id="77"></a></td><td>Mixed Development</td><td>Bengaluru  Rural</td><td>Devanahalli</td><td>15/06/2027</td><td>01/02/2026</td></tr>
<tr><td colspan="10">footer</td></tr>
</tbody></table>`;

const DETAIL = `
<script>var x = "<td>Latitude</td>";</script>
<div>Promoter Details</div><div>Present Address</div><div>#1, Someone's Home Street</div>
<div>PIN Code</div><div>:</div><div>560001</div>
<div>Aadhaar Number</div><div>:</div><div>1234 5678 9012</div>
<table>
<tr><td>Project Address</td><td>:</td><td>Sy. No. 12, Varthur Main Road, Bengaluru East</td></tr>
<tr><td>Taluk</td><td>:</td><td>Bengaluru East</td></tr>
<tr><td>Pin Code</td><td>:</td><td>560087</td></tr>
<tr><td>Latitude</td><td>:</td><td>12.9401</td></tr>
<tr><td>Longitude</td><td>:</td><td>77.7450</td></tr>
<tr><td>Approving Authority</td><td>:</td><td>BBMP - Bruhat Bengaluru Mahanagara Palike</td></tr>
<tr><td>Total Number of Inventories/Flats/Villas</td><td>:</td><td>240</td></tr>
</table>
<div>Occupancy certificate received?</div><div>:</div><div>YES</div>
<div>Occupancy certificate received date</div><div>:</div><div>25-11-2025</div>`;

describe('parseIndianDate', () => {
  it('reads both portal formats and rejects nonsense', () => {
    expect(parseIndianDate('31/12/2030')).toBe('2030-12-31');
    expect(parseIndianDate('5-1-2025')).toBe('2025-01-05');
    expect(parseIndianDate('31/02/2025')).toBeNull();
    expect(parseIndianDate('Certificate/Order')).toBeNull();
    expect(parseIndianDate('')).toBeNull();
  });
});

describe('parseCompletedList', () => {
  const rows = parseCompletedList(LIST);

  it('reads every project row and skips headers and footers', () => {
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({
      reraId: 'PRM/KA/RERA/1251/446/PR/010101/000001',
      promoter: 'ACME HOMES & CO',
      name: 'ACME GREENS',
      portalId: 1234,
      projectType: 'Residential/Group Housing',
      district: 'Bengaluru Urban',
      taluk: 'Bengaluru East',
      proposedCompletion: '2026-12-31',
      completionAppliedOn: '2025-11-22',
    });
  });

  it('keeps residential and mixed projects in Bengaluru Urban and Devanahalli only', () => {
    expect(rows.filter(isCandidate).map((r) => r.name)).toEqual(['ACME GREENS', 'AIRPORT VIEW']);
  });
});

describe('parseProjectDetails', () => {
  it('extracts project-level facts from the project section', () => {
    expect(parseProjectDetails(DETAIL)).toEqual({
      address: 'Sy. No. 12, Varthur Main Road, Bengaluru East',
      pinCode: '560087',
      lat: 12.9401,
      lng: 77.745,
      approvingAuthority: 'BBMP - Bruhat Bengaluru Mahanagara Palike',
      totalUnits: 240,
      ocReceived: true,
      ocDate: '2025-11-25',
      rawCoordinates: { Latitude: '12.9401', Longitude: '77.7450' },
      parserVersion: 3,
    });
  });

  it('sums the inventory rows of older filings that have no total-units field', () => {
    const older = DETAIL.replace(/<tr><td>Total Number[\s\S]*?<\/tr>/, '').replace(
      '</table>',
      `</table>
<div>Development Details</div>
<div>Type of Inventory</div><div>:</div><div>2 BHK</div><div>No of Inventory</div><div>:</div><div>60</div>
<div>Carpet Area (Sq Mtr)</div><div>:</div><div>5000SqMtr</div>
<div>Type of Inventory</div><div>:</div><div>3 BHK</div><div>No of Inventory</div><div>:</div><div>25</div>
<div>External Development</div><div>Work</div>
<div>Total units, Sold and Unsold units details</div>
<div>Type of Inventory</div><div>:</div><div>2 BHK</div><div>No of Inventory</div><div>:</div><div>60</div>`
    );
    expect(parseProjectDetails(older).totalUnits).toBe(85);
  });

  it("never picks up the promoter's personal address or PIN", () => {
    const details = parseProjectDetails(DETAIL);
    expect(JSON.stringify(details)).not.toContain('560001');
    expect(JSON.stringify(details)).not.toContain('Someone');
    expect(JSON.stringify(details)).not.toContain('1234 5678');
  });

  it('falls back to the tower total, then the quarterly report, skipping zeros', () => {
    const noTotal = DETAIL.replace(/<tr><td>Total Number[\s\S]*?<\/tr>/, '');
    const tower = (n: string) => `<div>Tower</div><div>Details</div><div>Total No of Units</div><div>${n}</div><div>Project</div>`;
    const report = '<div>Total number of Flats/Apartments of the Project</div><div>:</div><div>20</div>';
    expect(parseProjectDetails(noTotal + tower('88')).totalUnits).toBe(88);
    expect(parseProjectDetails(noTotal + tower('0') + report).totalUnits).toBe(20);
    expect(parseProjectDetails(noTotal + tower('0')).totalUnits).toBeNull();
  });

  it('treats empty fields as unknown', () => {
    const empty = DETAIL.replace('<div>YES</div>', '')
      .replace('<td>240</td>', '')
      .replace('<div>25-11-2025</div>', '');
    const details = parseProjectDetails(empty);
    expect(details.ocReceived).toBeNull();
    expect(details.totalUnits).toBeNull();
    expect(details.ocDate).toBeNull();
  });
});

describe('normaliseCoordinates', () => {
  it('accepts Bengaluru coordinates and fixes swapped ones', () => {
    expect(normaliseCoordinates('12.9221', '77.5375')).toEqual({ lat: 12.9221, lng: 77.5375 });
    expect(normaliseCoordinates('77.5375', '12.9221')).toEqual({ lat: 12.9221, lng: 77.5375 });
  });

  it('rejects missing, zero or far-away values', () => {
    expect(normaliseCoordinates(null, '77.5')).toBeNull();
    expect(normaliseCoordinates('0', '0')).toBeNull();
    expect(normaliseCoordinates('19.07', '72.87')).toBeNull();
  });
});

describe('parseCoordinate', () => {
  it('reads the formats promoters actually use', () => {
    expect(parseCoordinate('12.832389')).toBeCloseTo(12.832389, 6);
    expect(parseCoordinate('12°53\'26.7"N')).toBeCloseTo(12.890750, 5);
    expect(parseCoordinate('12Â°53\'26.7"N')).toBeCloseTo(12.890750, 5); // UTF-8 read as Latin-1
    expect(parseCoordinate('12* 57\' 15.40"')).toBeCloseTo(12.954278, 5);
    expect(parseCoordinate('13 1 46')).toBeCloseTo(13.029444, 5);
    expect(parseCoordinate('12 55 58 55')).toBeCloseTo(12.932931, 5);
    expect(parseCoordinate('12° 56\' 20.9645" & 12° 56\' 21.7486"')).toBeCloseTo(12.939157, 5);
    expect(parseCoordinate('13 degree 13 minute 48.96 second')).toBeCloseTo(13.2302667, 5);
    expect(parseCoordinate('12degree55\'59.0"')).toBeCloseTo(12.933056, 5);
  });

  it('rejects text and impossible minutes or seconds', () => {
    expect(parseCoordinate('Road and Private Property')).toBeNaN();
    expect(parseCoordinate('')).toBeNaN();
    expect(parseCoordinate(null)).toBeNaN();
    expect(parseCoordinate('12 75 10')).toBeNaN();
  });
});

describe('locateProject', () => {
  it('prefers the single filed point', () => {
    expect(locateProject({ Latitude: '12.9221', Longitude: '77.5375' })).toEqual({ lat: 12.9221, lng: 77.5375 });
  });

  it('uses the median of valid plot corners, ignoring a mistyped one', () => {
    expect(
      locateProject({
        'North Latitude': '12.832389', 'North Longitude': '77.648962',
        'East Latitude': '12.832389', 'East Longitude': '77.648962',
        // Mistyped: longitude repeats the latitude, so this corner is dropped.
        'West Latitude': '12.832389', 'West Longitude': '12.832389',
        'South Latitude': '12.832389', 'South Longitude': '77.648962',
      })
    ).toEqual({ lat: 12.832389, lng: 77.648962 });

    expect(
      locateProject({
        'North Latitude': '13.104772', 'North Longitude': '77.597949',
        'East Latitude': '13.104041', 'East Longitude': '77.598523',
        'West Latitude': '13.104208', 'West Longitude': '77.597876',
        'South Latitude': '13.103330', 'South Longitude': '77.598563',
      })
    ).toEqual({ lat: 13.104125, lng: 77.598236 });
  });

  it('fixes swapped DMS values and gives up on junk', () => {
    expect(locateProject({ Latitude: '77°38\'2.44"E', Longitude: '13° 4\'44.90"N' })).toEqual({
      lat: 13.079139,
      lng: 77.634011,
    });
    expect(locateProject({ Latitude: 'Road and Private Property', Longitude: 'Road and Private Property' })).toBeNull();
    expect(locateProject({ Latitude: '13 1 46', Longitude: '13 1 46' })).toBeNull();
  });

  it('pools values filed in the wrong boxes', () => {
    // Latitude in both fields of one corner, longitude in the next.
    expect(
      locateProject({
        'North Latitude': '13 1 46', 'North Longitude': '13 1 46',
        'East Latitude': '77 39 47', 'East Longitude': '77 39 47',
      })
    ).toEqual({ lat: 13.029444, lng: 77.663056 });
    // "lat,lng" typed into each field, one corner mistyped.
    expect(
      locateProject({
        'North Latitude': '12.9728328,77.7069033', 'North Longitude': '12.9728328,77.7069033',
        'West Latitude': '12.726733,77.7065342', 'West Longitude': '12.726733,77.7065342',
        'South Latitude': '12.971981,77.706672', 'South Longitude': '12.971981,77.706672',
      })
    ).toEqual({ lat: 12.971981, lng: 77.706672 });
    // Both halves in one field, split at the hemisphere letter.
    expect(locateProject({ 'North Latitude': '12°48\'16.4"N 77°42\'38.3"E' })).toEqual({
      lat: 12.804556,
      lng: 77.710639,
    });
  });

  it('still gives up when nothing pools into Bengaluru', () => {
    expect(locateProject({ 'North Latitude': '13', 'North Longitude': '77' })).toBeNull();
    expect(locateProject({ 'North Latitude': '13.045575', 'North Longitude': '80.203972' })).toBeNull();
    expect(locateProject({ 'North Latitude': '0', 'North Longitude': '0' })).toBeNull();
  });
});
