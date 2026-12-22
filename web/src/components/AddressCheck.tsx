'use client';

import OneField from './OneField';

/** One field: does this address answer from outside its operator's network? */
export default function AddressCheck() {
  return (
    <OneField
      id="acheck-address"
      api="/api/outside"
      field="address"
      label="Your node's public address"
      placeholder="https://gpu.example.com"
      url
      button="Check"
      busy="Checking"
      idle="Your address is used for this one check and is not kept."
      asking="Asking your address from here. This takes up to eight seconds."
      failed="This site could not run the check just now. Try again in a minute."
    />
  );
}
